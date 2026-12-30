import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { requireAuthenticatedUser, ResponseError } from '../_shared/auth.ts';
import { extractPdfText, inspectPdfBytes, isSafeResumeStoragePath } from '../_shared/pdf.ts';
import {
  detectPromptInjection,
  isQuoteGroundedInText,
  sanitizeUntrustedDelimiters,
} from '../_shared/promptInjection.ts';
import { callOpenRouterJson } from '../_shared/openrouter.ts';
import {
  RESUME_SCREENING_SYSTEM_PROMPT,
  buildScreeningUserPrompt,
} from '../_shared/prompts.ts';
import {
  ScreenResumeRequestSchema,
  ResumeScreeningOutputSchema,
} from '../_shared/schemas.ts';
import { calculateMatchPercentage } from '../_shared/scoring.ts';

interface JobSkillRow {
  id: string;
  skill_name: string;
  normalized_name: string;
  priority: 'required' | 'preferred';
  weight: number;
}

const MAX_REQUEST_BYTES = 4096;
const USER_RATE_LIMIT_MAX = 15; // 15 screenings per 10 min per authenticated HR user
const IP_RATE_LIMIT_MAX = 30; // 30 screenings per 10 min per client IP
const RATE_WINDOW_SECONDS = 600;
const PROCESSING_LOCK_MS = 2 * 60 * 1000;

function extractClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim().slice(0, 64);
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 64);
  return 'unknown';
}

async function logSecurityEvent(
  adminClient: Awaited<ReturnType<typeof requireAuthenticatedUser>>['adminClient'],
  params: {
    event_type: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    actor_id?: string | null;
    application_id?: string | null;
    ip_address?: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  // Best-effort structured security log (never logs API keys, tokens, or raw resume PII)
  try {
    await adminClient.from('security_events').insert({
      event_type: params.event_type,
      severity: params.severity,
      actor_id: params.actor_id ?? null,
      application_id: params.application_id ?? null,
      ip_address: params.ip_address ?? null,
      details: params.details ?? {},
    });
  } catch (err) {
    console.warn('security_events insert skipped:', err instanceof Error ? err.message : 'error');
  }
}

// ---------------------------------------------------------------------------
// Authenticated Resume Screening Pipeline (Supabase Edge Function — Deno)
// Flow: CORS -> JWT -> Request Size -> Distributed Rate Limit -> Load Job/App
//       -> Path Traversal Check -> PDF Magic-Byte/Active-Content Inspection
//       -> Text Extraction -> Prompt-Injection Detection & Delimiter Escaping
//       -> OpenRouter -> Strict Zod Validation -> Quote Grounding Check
//       -> Persist Results & Deterministic Score -> Audit & Security Logs
// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return jsonResponse({ data: null, error: 'Method not allowed' }, 405, req);
  }

  let applicationId: string | null = null;
  let actorId: string | null = null;
  let adminClientRef: Awaited<ReturnType<typeof requireAuthenticatedUser>>['adminClient'] | null =
    null;
  const clientIp = extractClientIp(req);

  try {
    // Region 1: Verify caller JWT and initialize backend service client
    const { user, adminClient } = await requireAuthenticatedUser(req);
    adminClientRef = adminClient;
    actorId = user.id;

    // Region 2: Enforce strict request body size limit before JSON parsing
    const contentLength = Number(req.headers.get('content-length') ?? '0');
    if (contentLength > MAX_REQUEST_BYTES) {
      throw new ResponseError('Request payload is too large.', 413);
    }
    const rawText = await req.text();
    if (rawText.length > MAX_REQUEST_BYTES) {
      throw new ResponseError('Request payload is too large.', 413);
    }

    let rawBody: unknown = null;
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      throw new ResponseError('Invalid JSON request body.', 400);
    }

    const parsedReq = ScreenResumeRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      throw new ResponseError('Invalid request payload: application_id must be a valid UUID.', 400);
    }
    applicationId = parsedReq.data.application_id;

    // Region 3: Distributed DB-backed rate limiting (user + IP buckets)
    const userLimit = await adminClient.rpc('check_rate_limit', {
      p_bucket_key: `screen_resume:user:${user.id}`,
      p_max_requests: USER_RATE_LIMIT_MAX,
      p_window_seconds: RATE_WINDOW_SECONDS,
    });
    const ipLimit =
      clientIp !== 'unknown'
        ? await adminClient.rpc('check_rate_limit', {
            p_bucket_key: `screen_resume:ip:${clientIp}`,
            p_max_requests: IP_RATE_LIMIT_MAX,
            p_window_seconds: RATE_WINDOW_SECONDS,
          })
        : { data: [{ allowed: true }], error: null };

    const userRow = Array.isArray(userLimit.data) ? userLimit.data[0] : null;
    const ipRow = Array.isArray(ipLimit.data) ? ipLimit.data[0] : null;

    if (userLimit.error || ipLimit.error) {
      console.warn(
        'check_rate_limit RPC unavailable (run 0004_security_hardening.sql):',
        userLimit.error?.message ?? ipLimit.error?.message,
      );
    } else if ((userRow && !userRow.allowed) || (ipRow && !ipRow.allowed)) {
      await logSecurityEvent(adminClient, {
        event_type: 'rate_limit_exceeded',
        severity: 'medium',
        actor_id: user.id,
        application_id: applicationId,
        ip_address: clientIp,
        details: { endpoint: 'screen-resume' },
      });
      throw new ResponseError(
        'Too many resume screening requests. Please wait a few minutes and try again.',
        429,
      );
    }

    // Region 4: Load application, parent job details, and skill requirements
    const { data: app, error: appErr } = await adminClient
      .from('applications')
      .select(
        `
        id,
        job_id,
        candidate_id,
        resume_storage_path,
        processing_status,
        updated_at,
        jobs (
          id,
          title,
          department,
          min_experience_years,
          description,
          required_weight,
          preferred_weight,
          job_skills ( id, skill_name, normalized_name, priority, weight )
        )
      `,
      )
      .eq('id', applicationId)
      .single();

    if (appErr || !app || !app.jobs) {
      throw new ResponseError('Application not found.', 404);
    }

    // Guard against concurrent duplicate analysis runs
    if (
      app.processing_status === 'processing' &&
      Date.now() - new Date(app.updated_at).getTime() < PROCESSING_LOCK_MS
    ) {
      throw new ResponseError(
        'This resume is currently being analyzed. Please wait for it to complete.',
        409,
      );
    }

    // Guard against path traversal in storage path
    if (!isSafeResumeStoragePath(app.resume_storage_path)) {
      await logSecurityEvent(adminClient, {
        event_type: 'invalid_storage_path',
        severity: 'high',
        actor_id: user.id,
        application_id: applicationId,
        ip_address: clientIp,
      });
      throw new ResponseError('Invalid resume file path.', 400);
    }

    const job = Array.isArray(app.jobs) ? app.jobs[0] : app.jobs;
    const jobSkills: JobSkillRow[] = Array.isArray(job.job_skills) ? job.job_skills : [];

    // Mark as processing (non-destructive — keeps prior valid data if AI fails)
    await adminClient
      .from('applications')
      .update({ processing_status: 'processing', processing_error: null })
      .eq('id', applicationId);

    // Region 5: Download PDF from private Storage, inspect bytes, and extract text
    const { data: fileBlob, error: downloadErr } = await adminClient.storage
      .from('resumes')
      .download(app.resume_storage_path);

    if (downloadErr || !fileBlob) {
      throw new ResponseError('Could not retrieve the uploaded PDF from secure storage.', 500);
    }

    const pdfBytes = new Uint8Array(await fileBlob.arrayBuffer());
    const inspection = inspectPdfBytes(pdfBytes);
    if (!inspection.valid) {
      await logSecurityEvent(adminClient, {
        event_type: inspection.dangerousToken ? 'malicious_pdf_blocked' : 'invalid_pdf_rejected',
        severity: inspection.dangerousToken ? 'high' : 'low',
        actor_id: user.id,
        application_id: applicationId,
        ip_address: clientIp,
        details: {
          token: inspection.dangerousToken ?? null,
          byte_length: pdfBytes.byteLength,
        },
      });
      throw new ResponseError(inspection.reason ?? 'Invalid PDF document.', 422);
    }

    const resumeText = await extractPdfText(pdfBytes);

    // Region 6: Scan for prompt-injection attempts (flag & log; DO NOT auto-reject!)
    const injectionScan = detectPromptInjection(resumeText);
    if (injectionScan.flagged) {
      await logSecurityEvent(adminClient, {
        event_type: 'prompt_injection_detected',
        severity: 'high',
        actor_id: user.id,
        application_id: applicationId,
        ip_address: clientIp,
        details: { reasons: injectionScan.reasons },
      });
    }

    // Escape any XML-like boundary tags inside untrusted resume text
    const safeResumeText = sanitizeUntrustedDelimiters(resumeText);

    // Region 7: Call OpenRouter with strict instruction/data separation (server-side only)
    const userPrompt = buildScreeningUserPrompt(
      {
        title: job.title,
        department: job.department,
        min_experience_years: Number(job.min_experience_years ?? 0),
        description: job.description,
        skills: jobSkills.map((s) => ({
          skill_name: s.skill_name,
          priority: s.priority,
        })),
      },
      safeResumeText,
    );

    const aiResult = await callOpenRouterJson(RESUME_SCREENING_SYSTEM_PROMPT, userPrompt);

    // Region 8: Parse & strictly validate LLM JSON response with Zod
    let jsonParsed: unknown;
    try {
      jsonParsed = JSON.parse(aiResult.content);
    } catch {
      throw new ResponseError('AI response was not valid JSON. Please retry analysis.', 502);
    }

    const validated = ResumeScreeningOutputSchema.safeParse(jsonParsed);
    if (!validated.success) {
      console.error('AI output schema mismatch:', validated.error.flatten());
      throw new ResponseError(
        'AI response did not match the expected structure. Please retry analysis.',
        502,
      );
    }

    const output = validated.data;

    // Region 9: Persist extracted candidate profile (always unverified until HR checks)
    const { error: candErr } = await adminClient
      .from('candidates')
      .update({
        full_name: output.candidate.full_name,
        email: output.candidate.email,
        phone: output.candidate.phone,
        location: output.candidate.location,
        years_experience: output.candidate.years_experience,
        current_title: output.candidate.current_title,
        education_summary: output.candidate.education_summary,
        work_history: output.candidate.work_history,
        extracted_skills: Array.from(
          new Set(output.candidate.extracted_skills.map((s) => s.trim()).filter(Boolean)),
        ),
        is_human_verified: false,
      })
      .eq('id', app.candidate_id);

    if (candErr) {
      console.error('Candidate update failed:', candErr.message);
      throw new ResponseError('Failed to save extracted candidate details.', 500);
    }

    // Region 10: Map AI matches to job_skills, verify quote grounding & compute deterministic score
    const aiMatchMap = new Map(
      output.skill_matches.map((m) => [m.skill_name.trim().toLowerCase(), m]),
    );

    const matchRows = jobSkills.map((js) => {
      const hit =
        aiMatchMap.get(js.normalized_name) ??
        aiMatchMap.get(js.skill_name.trim().toLowerCase());

      // Keep evidence quote only if genuinely grounded in the resume text
      const rawQuote = hit && hit.status !== 'missing' ? hit.evidence_quote : null;
      const groundedQuote = rawQuote && isQuoteGroundedInText(rawQuote, resumeText) ? rawQuote : null;

      return {
        application_id: applicationId!,
        job_skill_id: js.id,
        status: hit?.status ?? 'missing',
        evidence_quote: groundedQuote,
        reasoning:
          hit?.reasoning ??
          'No supporting evidence for this requirement was identified in the resume.',
        source: 'ai' as const,
        hr_note: null,
        updated_by: null,
      };
    });

    if (matchRows.length > 0) {
      const { error: matchErr } = await adminClient
        .from('skill_matches')
        .upsert(matchRows, { onConflict: 'application_id,job_skill_id' });

      if (matchErr) {
        console.error('Skill matches upsert failed:', matchErr.message);
        throw new ResponseError('Failed to save skill alignment results.', 500);
      }
    }

    // Filter summary evidence quotes to grounded quotes only
    const groundedSummaryEvidence = output.summary_evidence.map((item) => ({
      point: item.point,
      quote: item.quote && isQuoteGroundedInText(item.quote, resumeText) ? item.quote : null,
    }));

    const scoreInputs = jobSkills.map((js) => {
      const row = matchRows.find((r) => r.job_skill_id === js.id);
      return {
        priority: js.priority,
        weight: Number(js.weight ?? 1),
        status: row?.status ?? 'missing',
      };
    });

    const matchPercentage = calculateMatchPercentage(
      scoreInputs,
      Number(job.required_weight ?? 75),
      Number(job.preferred_weight ?? 25),
    );

    // Region 11: Finalize application snapshot & record audit trail event
    const updatePayload: Record<string, unknown> = {
      raw_resume_text: resumeText,
      processing_status: 'completed',
      processing_error: null,
      ai_summary: output.evaluation_summary,
      ai_summary_evidence: groundedSummaryEvidence,
      ai_model: aiResult.model,
      ai_processed_at: new Date().toISOString(),
      match_percentage: matchPercentage,
      prompt_injection_flagged: injectionScan.flagged,
      prompt_injection_reasons: injectionScan.reasons,
    };

    let { error: finalErr } = await adminClient
      .from('applications')
      .update(updatePayload)
      .eq('id', applicationId);

    // Fallback if 0004 migration hasn't added prompt_injection_* columns yet
    if (finalErr && /prompt_injection/i.test(finalErr.message)) {
      delete updatePayload.prompt_injection_flagged;
      delete updatePayload.prompt_injection_reasons;
      const retry = await adminClient
        .from('applications')
        .update(updatePayload)
        .eq('id', applicationId);
      finalErr = retry.error;
    }

    if (finalErr) {
      console.error('Application finalize failed:', finalErr.message);
      throw new ResponseError('Failed to finalize resume screening results.', 500);
    }

    await adminClient.from('audit_events').insert({
      application_id: applicationId,
      actor_id: user.id,
      event_type: 'ai_screened',
      metadata: {
        model: aiResult.model,
        match_percentage: matchPercentage,
        skills_evaluated: matchRows.length,
        prompt_injection_flagged: injectionScan.flagged,
      },
    });

    return jsonResponse(
      {
        data: {
          application_id: applicationId,
          processing_status: 'completed',
          match_percentage: matchPercentage,
          model: aiResult.model,
          prompt_injection_flagged: injectionScan.flagged,
        },
        error: null,
      },
      200,
      req,
    );
  } catch (err) {
    const status = err instanceof ResponseError ? err.status : 500;
    const message =
      err instanceof ResponseError
        ? err.message
        : 'An unexpected error occurred during resume analysis.';

    if (!(err instanceof ResponseError)) {
      console.error('screen-resume unhandled error:', err instanceof Error ? err.message : 'unknown');
    }

    // Do not overwrite status on 401/403/409/429 (caller or concurrency errors)
    if (
      applicationId &&
      adminClientRef &&
      status !== 401 &&
      status !== 403 &&
      status !== 409 &&
      status !== 429
    ) {
      await adminClientRef
        .from('applications')
        .update({
          processing_status: 'failed',
          processing_error: message,
        })
        .eq('id', applicationId);

      await logSecurityEvent(adminClientRef, {
        event_type: 'ai_processing_failed',
        severity: 'low',
        actor_id: actorId,
        application_id: applicationId,
        ip_address: clientIp,
        details: { status },
      });
    }

    return jsonResponse({ data: null, error: message }, status, req);
  }
});
