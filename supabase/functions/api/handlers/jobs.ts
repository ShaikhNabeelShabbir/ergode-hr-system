// ---------------------------------------------------------------------------
// API Request Handlers: Job Openings (`/api/v1/jobs`)
// Enforces Zod validation, allowlisted sorting, DB-level pagination,
// idempotent job creation (`Idempotency-Key`), and deterministic 204 deletes.
// ---------------------------------------------------------------------------
import type { SupabaseClient, User } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { apiError, apiSuccess } from '../../_shared/response.ts';
import {
  buildPaginationMeta,
  parsePagination,
  parseSort,
  sanitizeSearchTerm,
} from '../../_shared/pagination.ts';
import {
  claimIdempotencyKey,
  extractIdempotencyKey,
  finalizeIdempotencyKey,
} from '../../_shared/idempotency.ts';
import { JobCreateSchema, JobPatchSchema, UuidSchema } from '../validators.ts';

interface Ctx {
  req: Request;
  requestId: string;
  adminClient: SupabaseClient;
  user: User;
  url: URL;
  rateHeaders: Record<string, string>;
}

const JOB_SORT_ALLOWLIST: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  title: 'title',
  status: 'status',
  minExperienceYears: 'min_experience_years',
};

export async function listJobsHandler(ctx: Ctx): Promise<Response> {
  const { req, requestId, adminClient, url, rateHeaders } = ctx;
  const { page, limit, from, to } = parsePagination(url.searchParams);
  const { column, ascending } = parseSort(url.searchParams, JOB_SORT_ALLOWLIST, 'created_at', 'desc');
  const status = url.searchParams.get('status')?.trim();
  const search = sanitizeSearchTerm(url.searchParams.get('search'));

  let query = adminClient
    .from('jobs')
    .select(
      '*, job_skills (*), creator:profiles!jobs_created_by_fkey (id, full_name, email), applications (id)',
      { count: 'exact' },
    );

  if (status && ['open', 'paused', 'closed'].includes(status)) {
    query = query.eq('status', status);
  }
  if (search) {
    query = query.or(`title.ilike.%${search}%,department.ilike.%${search}%,location.ilike.%${search}%`);
  }

  const { data, count, error } = await query
    .order(column, { ascending })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError({
      req, requestId, status: 500, code: 'INTERNAL_ERROR',
      message: 'Failed to retrieve jobs.', extraHeaders: rateHeaders,
    });
  }

  const items = (data ?? []).map((row) => ({
    ...row,
    application_count: Array.isArray(row.applications) ? row.applications.length : 0,
    applications: undefined,
  }));

  return apiSuccess({
    req,
    requestId,
    message: 'Jobs retrieved successfully',
    data: items,
    pagination: buildPaginationMeta(page, limit, count ?? 0),
    extraHeaders: rateHeaders,
  });
}

export async function getJobHandler(ctx: Ctx, jobId: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(jobId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid job ID.', extraHeaders: rateHeaders });
  }

  const { data, error } = await adminClient
    .from('jobs')
    .select('*, job_skills (*), creator:profiles!jobs_created_by_fkey (id, full_name, email), applications (id)')
    .eq('id', jobId)
    .maybeSingle();

  if (error || !data) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Job opening not found.', extraHeaders: rateHeaders });
  }

  return apiSuccess({
    req,
    requestId,
    message: 'Job retrieved successfully',
    data: {
      ...data,
      application_count: Array.isArray(data.applications) ? data.applications.length : 0,
      applications: undefined,
    },
    extraHeaders: rateHeaders,
  });
}

export async function createJobHandler(ctx: Ctx, rawBody: string): Promise<Response> {
  const { req, requestId, adminClient, user, rateHeaders } = ctx;

  let idemKey: string | null = null;
  try {
    idemKey = extractIdempotencyKey(req);
  } catch {
    return apiError({
      req, requestId, status: 400, code: 'VALIDATION_ERROR',
      message: 'Idempotency-Key must be 8-128 alphanumeric/hyphen/underscore characters.',
      extraHeaders: rateHeaders,
    });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return apiError({ req, requestId, status: 400, code: 'INVALID_REQUEST', message: 'Invalid JSON body.', extraHeaders: rateHeaders });
  }

  const validated = JobCreateSchema.safeParse(parsedBody);
  if (!validated.success) {
    return apiError({
      req, requestId, status: 422, code: 'VALIDATION_ERROR',
      message: 'Invalid job opening payload.',
      details: validated.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      extraHeaders: rateHeaders,
    });
  }

  if (idemKey) {
    const claim = await claimIdempotencyKey(adminClient, user.id, 'POST:/v1/jobs', idemKey, rawBody);
    if (claim.state === 'hash_mismatch') {
      return apiError({ req, requestId, status: 409, code: 'IDEMPOTENCY_CONFLICT', message: 'Idempotency-Key already used with a different request payload.', extraHeaders: rateHeaders });
    }
    if (claim.state === 'in_progress') {
      return apiError({ req, requestId, status: 409, code: 'REQUEST_IN_PROGRESS', message: 'A request with this Idempotency-Key is currently processing.', extraHeaders: rateHeaders });
    }
    if (claim.state === 'replayed') {
      return apiSuccess({
        req, requestId, message: 'Job creation replayed from idempotency cache',
        data: claim.body, status: claim.status,
        extraHeaders: { ...rateHeaders, 'Idempotency-Replayed': 'true' },
      });
    }
  }

  const input = validated.data;
  const { data: job, error: jobErr } = await adminClient
    .from('jobs')
    .insert({
      created_by: user.id,
      title: input.title,
      department: input.department ?? null,
      location: input.location ?? null,
      employment_type: input.employment_type,
      min_experience_years: input.min_experience_years,
      description: input.description,
      status: input.status,
    })
    .select()
    .single();

  if (jobErr || !job) {
    if (idemKey) await finalizeIdempotencyKey(adminClient, user.id, 'POST:/v1/jobs', idemKey, 'failed', 500, null);
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'Failed to create job opening.', extraHeaders: rateHeaders });
  }

  const skillRows = input.skills.map((s) => ({
    job_id: job.id,
    skill_name: s.skill_name,
    normalized_name: s.skill_name.trim().toLowerCase(),
    priority: s.priority,
    weight: s.weight,
  }));
  await adminClient.from('job_skills').insert(skillRows);

  const { data: full } = await adminClient
    .from('jobs')
    .select('*, job_skills (*), creator:profiles!jobs_created_by_fkey (id, full_name, email)')
    .eq('id', job.id)
    .single();

  if (idemKey) {
    await finalizeIdempotencyKey(adminClient, user.id, 'POST:/v1/jobs', idemKey, 'completed', 201, full);
  }

  return apiSuccess({
    req, requestId, message: 'Job opening created successfully',
    data: full, status: 201, extraHeaders: rateHeaders,
  });
}

export async function patchJobHandler(ctx: Ctx, jobId: string, rawBody: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(jobId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid job ID.', extraHeaders: rateHeaders });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return apiError({ req, requestId, status: 400, code: 'INVALID_REQUEST', message: 'Invalid JSON body.', extraHeaders: rateHeaders });
  }

  const validated = JobPatchSchema.safeParse(parsedBody);
  if (!validated.success) {
    return apiError({
      req, requestId, status: 422, code: 'VALIDATION_ERROR',
      message: 'Invalid job update payload.',
      details: validated.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      extraHeaders: rateHeaders,
    });
  }

  const { data, error } = await adminClient
    .from('jobs')
    .update(validated.data)
    .eq('id', jobId)
    .select('*, job_skills (*), creator:profiles!jobs_created_by_fkey (id, full_name, email)')
    .maybeSingle();

  if (error || !data) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Job opening not found.', extraHeaders: rateHeaders });
  }

  return apiSuccess({ req, requestId, message: 'Job updated successfully', data, extraHeaders: rateHeaders });
}

export async function deleteJobHandler(ctx: Ctx, jobId: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(jobId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid job ID.', extraHeaders: rateHeaders });
  }

  const { error } = await adminClient.from('jobs').delete().eq('id', jobId);
  if (error) {
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'Failed to delete job.', extraHeaders: rateHeaders });
  }

  // Predictable repeat-request behavior: 204 No Content
  return new Response(null, { status: 204, headers: { ...rateHeaders, 'X-Request-Id': requestId } });
}
