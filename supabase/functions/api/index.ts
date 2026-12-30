import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { handleCorsPreflight } from '../_shared/cors.ts';
import { requireAuthenticatedUser, ResponseError } from '../_shared/auth.ts';
import { apiError, apiSuccess, createRequestId } from '../_shared/response.ts';
import { enforceRateLimit, extractTrustedClientIp } from '../_shared/rateLimit.ts';
import {
  createJobHandler,
  deleteJobHandler,
  getJobHandler,
  listJobsHandler,
  patchJobHandler,
} from './handlers/jobs.ts';
import {
  getCandidateHandler,
  listCandidatesHandler,
  patchCandidateHandler,
} from './handlers/candidates.ts';
import {
  createScreeningHandler,
  deleteApplicationHandler,
  getApplicationHandler,
  listApplicationsHandler,
  listAuditEventsHandler,
  patchApplicationHandler,
  patchSkillMatchHandler,
} from './handlers/applications.ts';
import {
  deleteInterviewQuestionHandler,
  generateInterviewQuestionsHandler,
  listInterviewQuestionsHandler,
} from './handlers/interviews.ts';

const MAX_BODY_BYTES = 64 * 1024; // 64 KB cap for JSON API mutations

/** Normalizes Supabase mount path so both `/api/v1/...` and `/v1/...` resolve cleanly. */
function normalizeRoutePath(pathname: string): string {
  return pathname
    .replace(/^\/functions\/v1\/api/, '')
    .replace(/^\/api(?=\/v\d+\/)/, '')
    .replace(/\/+$/, '') || '/';
}

// ---------------------------------------------------------------------------
// Versioned REST API Gateway (Supabase Edge Function: `api`)
// Canonical routes: `/api/v1/health`, `/api/v1/jobs`, `/api/v1/candidates`,
//                   `/api/v1/applications`, `/api/v1/jobs/:id/applications`,
//                   `/api/v1/applications/:id/screenings`,
//                   `/api/v1/applications/:id/skill-matches/:matchId`,
//                   `/api/v1/applications/:id/audit-events`
// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const requestId = createRequestId(req);
  const url = new URL(req.url);
  const route = normalizeRoutePath(url.pathname);
  const method = req.method.toUpperCase();
  const clientIp = extractTrustedClientIp(req);

  // Public health check (no auth, IP rate-limited)
  if (method === 'GET' && route === '/v1/health') {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    let rateHeaders: Record<string, string> = {};
    if (supabaseUrl && serviceKey) {
      const admin = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const rl = await enforceRateLimit(admin, `api_health:ip:${clientIp}`, 60, 60);
      rateHeaders = rl.headers;
      if (!rl.allowed) {
        return apiError({
          req, requestId, status: 429, code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please slow down.', extraHeaders: rateHeaders,
        });
      }
    }
    return apiSuccess({
      req, requestId, message: 'API is healthy',
      data: { status: 'ok', version: 'v1' }, extraHeaders: rateHeaders,
    });
  }

  // All remaining routes require a valid authenticated HR JWT
  try {
    const { user, adminClient } = await requireAuthenticatedUser(req);

    // Baseline per-user API rate limit (120 req/min standard; screenings add stricter limit)
    const rl = await enforceRateLimit(adminClient, `api:user:${user.id}`, 120, 60);
    if (!rl.allowed) {
      return apiError({
        req, requestId, status: 429, code: 'RATE_LIMIT_EXCEEDED',
        message: 'API rate limit exceeded. Please retry shortly.',
        extraHeaders: rl.headers,
      });
    }

    // Read JSON body with strict size limit on mutating methods
    let rawBody = '';
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      const contentLen = Number(req.headers.get('content-length') ?? '0');
      if (contentLen > MAX_BODY_BYTES) {
        return apiError({ req, requestId, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.', extraHeaders: rl.headers });
      }
      rawBody = await req.text();
      if (rawBody.length > MAX_BODY_BYTES) {
        return apiError({ req, requestId, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.', extraHeaders: rl.headers });
      }
      const contentType = req.headers.get('content-type') ?? '';
      if (rawBody.length > 0 && !contentType.includes('application/json')) {
        return apiError({ req, requestId, status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type must be application/json.', extraHeaders: rl.headers });
      }
    }

    const baseCtx = { req, requestId, adminClient, user, url, clientIp, rateHeaders: rl.headers };

    // --- Jobs routes ---
    if (route === '/v1/jobs') {
      if (method === 'GET') return await listJobsHandler(baseCtx);
      if (method === 'POST') return await createJobHandler(baseCtx, rawBody);
    }
    const jobMatch = route.match(/^\/v1\/jobs\/([^/]+)$/);
    if (jobMatch) {
      if (method === 'GET') return await getJobHandler(baseCtx, jobMatch[1]);
      if (method === 'PATCH') return await patchJobHandler(baseCtx, jobMatch[1], rawBody);
      if (method === 'DELETE') return await deleteJobHandler(baseCtx, jobMatch[1]);
    }
    const jobAppsMatch = route.match(/^\/v1\/jobs\/([^/]+)\/applications$/);
    if (jobAppsMatch && method === 'GET') {
      return await listApplicationsHandler(baseCtx, jobAppsMatch[1]);
    }

    // --- Candidates routes ---
    if (route === '/v1/candidates' && method === 'GET') {
      return await listCandidatesHandler(baseCtx);
    }
    const candMatch = route.match(/^\/v1\/candidates\/([^/]+)$/);
    if (candMatch) {
      if (method === 'GET') return await getCandidateHandler(baseCtx, candMatch[1]);
      if (method === 'PATCH') return await patchCandidateHandler(baseCtx, candMatch[1], rawBody);
    }

    // --- Applications routes ---
    if (route === '/v1/applications' && method === 'GET') {
      return await listApplicationsHandler(baseCtx);
    }
    const appMatch = route.match(/^\/v1\/applications\/([^/]+)$/);
    if (appMatch) {
      if (method === 'GET') return await getApplicationHandler(baseCtx, appMatch[1]);
      if (method === 'PATCH') return await patchApplicationHandler(baseCtx, appMatch[1], rawBody);
      if (method === 'DELETE') return await deleteApplicationHandler(baseCtx, appMatch[1]);
    }
    const screenMatch = route.match(/^\/v1\/applications\/([^/]+)\/screenings$/);
    if (screenMatch && method === 'POST') {
      return await createScreeningHandler(baseCtx, screenMatch[1]);
    }
    const skillOverrideMatch = route.match(/^\/v1\/applications\/([^/]+)\/skill-matches\/([^/]+)$/);
    if (skillOverrideMatch && method === 'PATCH') {
      return await patchSkillMatchHandler(baseCtx, skillOverrideMatch[1], skillOverrideMatch[2], rawBody);
    }
    const auditMatch = route.match(/^\/v1\/applications\/([^/]+)\/audit-events$/);
    if (auditMatch && method === 'GET') {
      return await listAuditEventsHandler(baseCtx, auditMatch[1]);
    }
    const iqMatch = route.match(/^\/v1\/applications\/([^/]+)\/interview-questions$/);
    if (iqMatch) {
      if (method === 'GET') return await listInterviewQuestionsHandler(baseCtx, iqMatch[1]);
      if (method === 'POST') return await generateInterviewQuestionsHandler(baseCtx, iqMatch[1]);
    }
    const iqDelMatch = route.match(/^\/v1\/applications\/([^/]+)\/interview-questions\/([^/]+)$/);
    if (iqDelMatch && method === 'DELETE') {
      return await deleteInterviewQuestionHandler(baseCtx, iqDelMatch[1], iqDelMatch[2]);
    }

    return apiError({
      req, requestId, status: 404, code: 'NOT_FOUND',
      message: `Route ${method} ${route} not found.`, extraHeaders: rl.headers,
    });
  } catch (err) {
    if (err instanceof ResponseError) {
      const code = err.status === 401 ? 'UNAUTHORIZED' : err.status === 403 ? 'FORBIDDEN' : 'INVALID_REQUEST';
      return apiError({ req, requestId, status: err.status, code, message: err.message });
    }
    console.error('API gateway error:', err instanceof Error ? err.message : 'unknown');
    return apiError({ req, requestId, status: 500, code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' });
  }
});
