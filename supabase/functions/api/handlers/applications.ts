import type { SupabaseClient, User } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { apiError, apiSuccess } from '../../_shared/response.ts';
import { ResponseError } from '../../_shared/auth.ts';
import { buildPaginationMeta, parsePagination, parseSort } from '../../_shared/pagination.ts';
import {
  claimIdempotencyKey,
  extractIdempotencyKey,
  finalizeIdempotencyKey,
} from '../../_shared/idempotency.ts';
import { enforceRateLimit } from '../../_shared/rateLimit.ts';
import { executeResumeScreening, logSecurityEvent } from '../../_shared/screeningService.ts';
import { calculateMatchPercentage } from '../../_shared/scoring.ts';
import {
  ApplicationPatchSchema,
  SkillMatchPatchSchema,
  UuidSchema,
} from '../validators.ts';

interface Ctx {
  req: Request;
  requestId: string;
  adminClient: SupabaseClient;
  user: User;
  url: URL;
  clientIp: string;
  rateHeaders: Record<string, string>;
}

const APP_SORT_ALLOWLIST: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  matchPercentage: 'match_percentage',
  status: 'status',
};

export async function listApplicationsHandler(ctx: Ctx, forcedJobId?: string): Promise<Response> {
  const { req, requestId, adminClient, url, rateHeaders } = ctx;
  const { page, limit, from, to } = parsePagination(url.searchParams);
  const { column, ascending } = parseSort(url.searchParams, APP_SORT_ALLOWLIST, 'created_at', 'desc');
  const jobId = forcedJobId ?? url.searchParams.get('jobId')?.trim();
  const status = url.searchParams.get('status')?.trim();

  if (jobId && !UuidSchema.safeParse(jobId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid jobId filter.', extraHeaders: rateHeaders });
  }

  let query = adminClient
    .from('applications')
    .select(
      `
      id, job_id, candidate_id, created_by, status, resume_filename, resume_size_bytes,
      processing_status, processing_error, match_percentage, ai_model, ai_processed_at,
      prompt_injection_flagged, prompt_injection_reasons, created_at, updated_at,
      candidates (id, full_name, email, current_title, years_experience, extracted_skills, is_human_verified),
      jobs (id, title, department, location, status),
      uploader:profiles!applications_created_by_fkey (id, full_name, email)
    `,
      { count: 'exact' },
    );

  if (jobId) query = query.eq('job_id', jobId);
  if (status && ['new', 'in_review', 'interview', 'shortlisted', 'on_hold', 'not_proceeding'].includes(status)) {
    query = query.eq('status', status);
  }

  const { data, count, error } = await query
    .order(column, { ascending, nullsFirst: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'Failed to retrieve applications.', extraHeaders: rateHeaders });
  }

  return apiSuccess({
    req,
    requestId,
    message: 'Applications retrieved successfully',
    data: data ?? [],
    pagination: buildPaginationMeta(page, limit, count ?? 0),
    extraHeaders: rateHeaders,
  });
}

export async function getApplicationHandler(ctx: Ctx, appId: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(appId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid application ID.', extraHeaders: rateHeaders });
  }

  const { data, error } = await adminClient
    .from('applications')
    .select(
      `
      id, job_id, candidate_id, created_by, status, resume_storage_path, resume_filename,
      resume_size_bytes, processing_status, processing_error, ai_summary, ai_summary_evidence,
      ai_model, ai_processed_at, match_percentage, hr_notes, prompt_injection_flagged,
      prompt_injection_reasons, created_at, updated_at,
      candidates (*),
      jobs (*, job_skills (*)),
      skill_matches (*, job_skills (*)),
      uploader:profiles!applications_created_by_fkey (id, full_name, email)
    `,
    )
    .eq('id', appId)
    .maybeSingle();

  if (error || !data) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Application not found.', extraHeaders: rateHeaders });
  }

  return apiSuccess({ req, requestId, message: 'Application retrieved successfully', data, extraHeaders: rateHeaders });
}

export async function patchApplicationHandler(ctx: Ctx, appId: string, rawBody: string): Promise<Response> {
  const { req, requestId, adminClient, user, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(appId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid application ID.', extraHeaders: rateHeaders });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return apiError({ req, requestId, status: 400, code: 'INVALID_REQUEST', message: 'Invalid JSON body.', extraHeaders: rateHeaders });
  }

  const validated = ApplicationPatchSchema.safeParse(parsedBody);
  if (!validated.success) {
    return apiError({
      req, requestId, status: 422, code: 'VALIDATION_ERROR',
      message: 'Invalid application update payload.',
      details: validated.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      extraHeaders: rateHeaders,
    });
  }

  const { data: prev } = await adminClient.from('applications').select('status').eq('id', appId).maybeSingle();
  if (!prev) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Application not found.', extraHeaders: rateHeaders });
  }

  const { data, error } = await adminClient
    .from('applications')
    .update(validated.data)
    .eq('id', appId)
    .select('id, status, hr_notes, updated_at')
    .single();

  if (error) {
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'Failed to update application.', extraHeaders: rateHeaders });
  }

  if (validated.data.status && validated.data.status !== prev.status) {
    await adminClient.from('audit_events').insert({
      application_id: appId,
      actor_id: user.id,
      event_type: 'status_changed',
      metadata: { from: prev.status, to: validated.data.status },
    });
  }

  return apiSuccess({ req, requestId, message: 'Application updated successfully', data, extraHeaders: rateHeaders });
}

export async function deleteApplicationHandler(ctx: Ctx, appId: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(appId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid application ID.', extraHeaders: rateHeaders });
  }

  const { data: app } = await adminClient.from('applications').select('resume_storage_path').eq('id', appId).maybeSingle();
  if (app?.resume_storage_path) {
    await adminClient.storage.from('resumes').remove([app.resume_storage_path]);
  }
  await adminClient.from('applications').delete().eq('id', appId);
  return new Response(null, { status: 204, headers: { ...rateHeaders, 'X-Request-Id': requestId } });
}

export async function createScreeningHandler(ctx: Ctx, appId: string): Promise<Response> {
  const { req, requestId, adminClient, user, clientIp } = ctx;
  if (!UuidSchema.safeParse(appId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid application ID.' });
  }

  // Stricter dedicated AI screening rate limits (15 / 10 min per user, 30 / 10 min per IP)
  const userRl = await enforceRateLimit(adminClient, `screen_resume:user:${user.id}`, 15, 600);
  const ipRl =
    clientIp !== 'unknown'
      ? await enforceRateLimit(adminClient, `screen_resume:ip:${clientIp}`, 30, 600)
      : { allowed: true, headers: {} };

  if (!userRl.allowed || !ipRl.allowed) {
    await logSecurityEvent(adminClient, {
      event_type: 'rate_limit_exceeded',
      severity: 'medium',
      actor_id: user.id,
      application_id: appId,
      ip_address: clientIp,
      details: { endpoint: 'POST /v1/applications/:id/screenings' },
    });
    return apiError({
      req, requestId, status: 429, code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many resume screening requests. Please wait a few minutes before retrying.',
      extraHeaders: userRl.headers,
    });
  }

  let idemKey: string | null = null;
  try {
    idemKey = extractIdempotencyKey(req);
  } catch {
    return apiError({
      req, requestId, status: 400, code: 'VALIDATION_ERROR',
      message: 'Idempotency-Key must be 8-128 alphanumeric/hyphen/underscore characters.',
      extraHeaders: userRl.headers,
    });
  }

  const operation = `POST:/v1/applications/${appId}/screenings`;
  if (idemKey) {
    const claim = await claimIdempotencyKey(adminClient, user.id, operation, idemKey, appId);
    if (claim.state === 'hash_mismatch') {
      return apiError({ req, requestId, status: 409, code: 'IDEMPOTENCY_CONFLICT', message: 'Idempotency-Key reused with a different request.', extraHeaders: userRl.headers });
    }
    if (claim.state === 'in_progress') {
      return apiError({ req, requestId, status: 409, code: 'REQUEST_IN_PROGRESS', message: 'Screening with this Idempotency-Key is already in progress.', extraHeaders: userRl.headers });
    }
    if (claim.state === 'replayed') {
      return apiSuccess({
        req, requestId, message: 'Screening result replayed from idempotency cache',
        data: claim.body, status: claim.status,
        extraHeaders: { ...userRl.headers, 'Idempotency-Replayed': 'true' },
      });
    }
  }

  try {
    const result = await executeResumeScreening({
      adminClient,
      applicationId: appId,
      actorId: user.id,
      clientIp,
    });

    if (idemKey) {
      await finalizeIdempotencyKey(adminClient, user.id, operation, idemKey, 'completed', 200, result);
    }

    return apiSuccess({
      req, requestId, message: 'Resume screening completed successfully',
      data: result, status: 200, extraHeaders: userRl.headers,
    });
  } catch (err) {
    const status = err instanceof ResponseError ? err.status : 500;
    const message = err instanceof ResponseError ? err.message : 'Unexpected error during resume screening.';
    if (idemKey) {
      await finalizeIdempotencyKey(adminClient, user.id, operation, idemKey, 'failed', status, null);
    }
    const code =
      status === 404 ? 'NOT_FOUND'
        : status === 409 ? 'CONFLICT'
          : status === 422 ? 'VALIDATION_ERROR'
            : status === 502 ? 'BAD_GATEWAY'
              : status === 503 ? 'SERVICE_UNAVAILABLE'
                : 'INTERNAL_ERROR';
    return apiError({ req, requestId, status, code, message, extraHeaders: userRl.headers });
  }
}

export async function patchSkillMatchHandler(
  ctx: Ctx,
  appId: string,
  matchId: string,
  rawBody: string,
): Promise<Response> {
  const { req, requestId, adminClient, user, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(appId).success || !UuidSchema.safeParse(matchId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid ID format.', extraHeaders: rateHeaders });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return apiError({ req, requestId, status: 400, code: 'INVALID_REQUEST', message: 'Invalid JSON body.', extraHeaders: rateHeaders });
  }

  const validated = SkillMatchPatchSchema.safeParse(parsedBody);
  if (!validated.success) {
    return apiError({
      req, requestId, status: 422, code: 'VALIDATION_ERROR',
      message: 'Invalid skill match override payload.',
      details: validated.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      extraHeaders: rateHeaders,
    });
  }

  const { data: existing } = await adminClient
    .from('skill_matches')
    .select('id, status, job_skills (skill_name)')
    .eq('id', matchId)
    .eq('application_id', appId)
    .maybeSingle();

  if (!existing) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Skill match record not found.', extraHeaders: rateHeaders });
  }

  await adminClient
    .from('skill_matches')
    .update({
      status: validated.data.status,
      source: 'human',
      hr_note: validated.data.hr_note ?? null,
      updated_by: user.id,
    })
    .eq('id', matchId);

  // Recalculate deterministic match percentage across all skills for this application
  const { data: allMatches } = await adminClient
    .from('skill_matches')
    .select('status, job_skills (priority, weight)')
    .eq('application_id', appId);
  const { data: appRow } = await adminClient
    .from('applications')
    .select('jobs (required_weight, preferred_weight)')
    .eq('id', appId)
    .single();

  const jobWeights = Array.isArray(appRow?.jobs) ? appRow?.jobs[0] : appRow?.jobs;
  const scoreInputs = (allMatches ?? []).map((m) => {
    const js = Array.isArray(m.job_skills) ? m.job_skills[0] : m.job_skills;
    return {
      priority: (js?.priority ?? 'required') as 'required' | 'preferred',
      weight: Number(js?.weight ?? 1),
      status: m.status as 'matched' | 'partial' | 'missing',
    };
  });
  const newPct = calculateMatchPercentage(
    scoreInputs,
    Number(jobWeights?.required_weight ?? 75),
    Number(jobWeights?.preferred_weight ?? 25),
  );

  await adminClient.from('applications').update({ match_percentage: newPct }).eq('id', appId);

  const skillMeta = Array.isArray(existing.job_skills) ? existing.job_skills[0] : existing.job_skills;
  await adminClient.from('audit_events').insert({
    application_id: appId,
    actor_id: user.id,
    event_type: 'skill_overridden',
    metadata: {
      skill: skillMeta?.skill_name ?? '',
      from: existing.status,
      to: validated.data.status,
      match_percentage: newPct,
    },
  });

  return apiSuccess({
    req, requestId, message: 'Skill match overridden and score recalculated',
    data: { id: matchId, status: validated.data.status, source: 'human', match_percentage: newPct },
    extraHeaders: rateHeaders,
  });
}

export async function listAuditEventsHandler(ctx: Ctx, appId: string): Promise<Response> {
  const { req, requestId, adminClient, url, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(appId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid application ID.', extraHeaders: rateHeaders });
  }
  const { page, limit, from, to } = parsePagination(url.searchParams);

  const { data, count, error } = await adminClient
    .from('audit_events')
    .select('*, profiles (full_name, email)', { count: 'exact' })
    .eq('application_id', appId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'Failed to retrieve audit events.', extraHeaders: rateHeaders });
  }

  return apiSuccess({
    req, requestId, message: 'Audit events retrieved successfully',
    data: data ?? [],
    pagination: buildPaginationMeta(page, limit, count ?? 0),
    extraHeaders: rateHeaders,
  });
}
