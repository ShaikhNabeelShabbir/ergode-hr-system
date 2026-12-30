import { handleCorsPreflight } from '../_shared/cors.ts';
import { requireAuthenticatedUser, ResponseError } from '../_shared/auth.ts';
import { apiError, apiSuccess, createRequestId } from '../_shared/response.ts';
import { enforceRateLimit, extractTrustedClientIp } from '../_shared/rateLimit.ts';
import { ScreenResumeRequestSchema } from '../_shared/schemas.ts';
import { executeResumeScreening, logSecurityEvent } from '../_shared/screeningService.ts';

const MAX_REQUEST_BYTES = 4096;

// ---------------------------------------------------------------------------
// Backward-Compatible Edge Function (`screen-resume`)
// DEPRECATED in favor of `POST /api/v1/applications/:id/screenings`.
// Delegates directly to shared `executeResumeScreening()` so zero logic is duplicated.
// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const requestId = createRequestId(req);
  const depHeaders = {
    Deprecation: 'true',
    Link: '</functions/v1/api/v1/applications/{id}/screenings>; rel="successor-version"',
  };

  if (req.method !== 'POST') {
    return apiError({
      req, requestId, status: 405, code: 'INVALID_REQUEST',
      message: 'Method not allowed.', extraHeaders: depHeaders,
    });
  }

  const clientIp = extractTrustedClientIp(req);

  try {
    const { user, adminClient } = await requireAuthenticatedUser(req);

    const contentLength = Number(req.headers.get('content-length') ?? '0');
    if (contentLength > MAX_REQUEST_BYTES) {
      return apiError({ req, requestId, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.', extraHeaders: depHeaders });
    }
    const rawText = await req.text();
    if (rawText.length > MAX_REQUEST_BYTES) {
      return apiError({ req, requestId, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.', extraHeaders: depHeaders });
    }

    let rawBody: unknown;
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      return apiError({ req, requestId, status: 400, code: 'INVALID_REQUEST', message: 'Invalid JSON request body.', extraHeaders: depHeaders });
    }

    const parsed = ScreenResumeRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return apiError({
        req, requestId, status: 400, code: 'VALIDATION_ERROR',
        message: 'Invalid request payload: application_id must be a valid UUID.',
        extraHeaders: depHeaders,
      });
    }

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
        application_id: parsed.data.application_id,
        ip_address: clientIp,
        details: { endpoint: 'screen-resume' },
      });
      return apiError({
        req, requestId, status: 429, code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many resume screening requests. Please wait a few minutes and try again.',
        extraHeaders: { ...depHeaders, ...userRl.headers },
      });
    }

    const result = await executeResumeScreening({
      adminClient,
      applicationId: parsed.data.application_id,
      actorId: user.id,
      clientIp,
    });

    return apiSuccess({
      req,
      requestId,
      message: 'Resume screening completed successfully',
      data: result,
      extraHeaders: { ...depHeaders, ...userRl.headers },
    });
  } catch (err) {
    const status = err instanceof ResponseError ? err.status : 500;
    const message = err instanceof ResponseError ? err.message : 'An unexpected error occurred during resume analysis.';
    const code =
      status === 401 ? 'UNAUTHORIZED'
        : status === 403 ? 'FORBIDDEN'
          : status === 404 ? 'NOT_FOUND'
            : status === 409 ? 'CONFLICT'
              : status === 422 ? 'VALIDATION_ERROR'
                : status === 502 ? 'BAD_GATEWAY'
                  : status === 503 ? 'SERVICE_UNAVAILABLE'
                    : 'INTERNAL_ERROR';
    return apiError({ req, requestId, status, code, message, extraHeaders: depHeaders });
  }
});
