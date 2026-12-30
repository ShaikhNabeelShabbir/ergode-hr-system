import type { SupabaseClient, User } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { apiError, apiSuccess } from '../../_shared/response.ts';
import {
  buildPaginationMeta,
  parsePagination,
  parseSort,
  sanitizeSearchTerm,
} from '../../_shared/pagination.ts';
import { CandidatePatchSchema, UuidSchema } from '../validators.ts';

interface Ctx {
  req: Request;
  requestId: string;
  adminClient: SupabaseClient;
  user: User;
  url: URL;
  rateHeaders: Record<string, string>;
}

const CANDIDATE_SORT_ALLOWLIST: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  fullName: 'full_name',
  yearsExperience: 'years_experience',
};

export async function listCandidatesHandler(ctx: Ctx): Promise<Response> {
  const { req, requestId, adminClient, url, rateHeaders } = ctx;
  const { page, limit, from, to } = parsePagination(url.searchParams);
  const { column, ascending } = parseSort(url.searchParams, CANDIDATE_SORT_ALLOWLIST, 'created_at', 'desc');
  const search = sanitizeSearchTerm(url.searchParams.get('search'));
  const expMin = Number(url.searchParams.get('experienceMin'));
  const expMax = Number(url.searchParams.get('experienceMax'));
  const verified = url.searchParams.get('verified');

  let query = adminClient.from('candidates').select('*', { count: 'exact' });

  if (search) {
    query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,current_title.ilike.%${search}%`);
  }
  if (url.searchParams.has('experienceMin') && Number.isFinite(expMin) && expMin >= 0) {
    query = query.gte('years_experience', expMin);
  }
  if (url.searchParams.has('experienceMax') && Number.isFinite(expMax) && expMax >= 0) {
    query = query.lte('years_experience', expMax);
  }
  if (verified === 'true' || verified === 'false') {
    query = query.eq('is_human_verified', verified === 'true');
  }

  const { data, count, error } = await query
    .order(column, { ascending, nullsFirst: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) {
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'Failed to retrieve candidates.', extraHeaders: rateHeaders });
  }

  return apiSuccess({
    req,
    requestId,
    message: 'Candidates retrieved successfully',
    data: data ?? [],
    pagination: buildPaginationMeta(page, limit, count ?? 0),
    extraHeaders: rateHeaders,
  });
}

export async function getCandidateHandler(ctx: Ctx, candidateId: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(candidateId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid candidate ID.', extraHeaders: rateHeaders });
  }

  const { data, error } = await adminClient
    .from('candidates')
    .select('*')
    .eq('id', candidateId)
    .maybeSingle();

  if (error || !data) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Candidate not found.', extraHeaders: rateHeaders });
  }

  return apiSuccess({ req, requestId, message: 'Candidate retrieved successfully', data, extraHeaders: rateHeaders });
}

export async function patchCandidateHandler(ctx: Ctx, candidateId: string, rawBody: string): Promise<Response> {
  const { req, requestId, adminClient, rateHeaders } = ctx;
  if (!UuidSchema.safeParse(candidateId).success) {
    return apiError({ req, requestId, status: 400, code: 'VALIDATION_ERROR', message: 'Invalid candidate ID.', extraHeaders: rateHeaders });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return apiError({ req, requestId, status: 400, code: 'INVALID_REQUEST', message: 'Invalid JSON body.', extraHeaders: rateHeaders });
  }

  const validated = CandidatePatchSchema.safeParse(parsedBody);
  if (!validated.success) {
    return apiError({
      req, requestId, status: 422, code: 'VALIDATION_ERROR',
      message: 'Invalid candidate update payload.',
      details: validated.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      extraHeaders: rateHeaders,
    });
  }

  const { data, error } = await adminClient
    .from('candidates')
    .update({ ...validated.data, is_human_verified: true })
    .eq('id', candidateId)
    .select('*')
    .maybeSingle();

  if (error || !data) {
    return apiError({ req, requestId, status: 404, code: 'NOT_FOUND', message: 'Candidate not found.', extraHeaders: rateHeaders });
  }

  return apiSuccess({ req, requestId, message: 'Candidate updated and marked verified', data, extraHeaders: rateHeaders });
}
