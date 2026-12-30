import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { ResponseError } from '../_shared/auth.ts';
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
import { ResumeScreeningOutputSchema } from '../_shared/schemas.ts';
import { calculateMatchPercentage } from '../_shared/scoring.ts';
import { detectLikelyDuplicate } from '../_shared/duplicates.ts';

interface JobSkillRow {
  id: string;
  skill_name: string;
  normalized_name: string;
  priority: 'required' | 'preferred';
  weight: number;
}

const PROCESSING_LOCK_MS = 2 * 60 * 1000;

export interface ScreeningRunResult {
  application_id: string;
  processing_status: 'completed';
  match_percentage: number | null;
  model: string;
  prompt_injection_flagged: boolean;
}

export async function logSecurityEvent(
  adminClient: SupabaseClient,
  params: {
    event_type: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    actor_id?: string | null;
    application_id?: string | null;
    ip_address?: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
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

/**
 * Shared business logic for AI resume screening.
 * Reused by BOTH `POST /api/v1/applications/:id/screenings` and the
 * backward-compatible `screen-resume` Edge Function (zero duplicated logic).
 */
export async function executeResumeScreening(params: {
  adminClient: SupabaseClient;
  applicationId: string;
  actorId: string;
  clientIp: string;
}): Promise<ScreeningRunResult> {
  const { adminClient, applicationId, actorId, clientIp } = params;

  try {
    // 1. Load application + parent job + job skills
    const { data: app, error: appErr } = await adminClient
      .from('applications')
      .select(
        `
        id, job_id, candidate_id, resume_storage_path, resume_sha256, processing_status, updated_at,
        jobs (
          id, title, department, min_experience_years, description,
          required_weight, preferred_weight,
          job_skills ( id, skill_name, normalized_name, priority, weight )
        )
      `,
      )
      .eq('id', applicationId)
      .single();

    if (appErr || !app || !app.jobs) {
      throw new ResponseError('Application not found.', 404);
    }

    // Concurrency guard
    if (
      app.processing_status === 'processing' &&
      Date.now() - new Date(app.updated_at).getTime() < PROCESSING_LOCK_MS
    ) {
      throw new ResponseError(
        'This resume is currently being analyzed. Please wait for it to complete.',
        409,
      );
    }

    if (!isSafeResumeStoragePath(app.resume_storage_path)) {
      await logSecurityEvent(adminClient, {
        event_type: 'invalid_storage_path',
        severity: 'high',
        actor_id: actorId,
        application_id: applicationId,
        ip_address: clientIp,
      });
      throw new ResponseError('Invalid resume file path.', 400);
    }

    const job = Array.isArray(app.jobs) ? app.jobs[0] : app.jobs;
    const jobSkills: JobSkillRow[] = Array.isArray(job.job_skills) ? job.job_skills : [];

    await adminClient
      .from('applications')
      .update({ processing_status: 'processing', processing_error: null })
      .eq('id', applicationId);

    // 2. Download PDF & inspect magic bytes / active scripts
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
        actor_id: actorId,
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

    // 3. Prompt-injection scan & delimiter sanitization
    const injectionScan = detectPromptInjection(resumeText);
    if (injectionScan.flagged) {
      await logSecurityEvent(adminClient, {
        event_type: 'prompt_injection_detected',
        severity: 'high',
        actor_id: actorId,
        application_id: applicationId,
        ip_address: clientIp,
        details: { reasons: injectionScan.reasons },
      });
    }

    const safeResumeText = sanitizeUntrustedDelimiters(resumeText);

    // 4. Call OpenRouter server-side only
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

    // 5. Parse & validate structured JSON with Zod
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

    // 6. Save extracted candidate details (always starts unverified)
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
      throw new ResponseError('Failed to save extracted candidate details.', 500);
    }

    // 7. Ground evidence quotes & compute deterministic score
    const aiMatchMap = new Map(
      output.skill_matches.map((m) => [m.skill_name.trim().toLowerCase(), m]),
    );

    const matchRows = jobSkills.map((js) => {
      const hit =
        aiMatchMap.get(js.normalized_name) ??
        aiMatchMap.get(js.skill_name.trim().toLowerCase());
      const rawQuote = hit && hit.status !== 'missing' ? hit.evidence_quote : null;
      const groundedQuote =
        rawQuote && isQuoteGroundedInText(rawQuote, resumeText) ? rawQuote : null;

      return {
        application_id: applicationId,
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
        throw new ResponseError('Failed to save skill alignment results.', 500);
      }
    }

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

    // 7b. Detect likely duplicate resumes (non-blocking flag for human review)
    const duplicate = await detectLikelyDuplicate(adminClient, {
      applicationId,
      resumeSha256: app.resume_sha256,
      email: output.candidate.email,
      fullName: output.candidate.full_name,
    });

    // 8. Finalize application record & log audit event
    const updatePayload: Record<string, unknown> = {
      raw_resume_text: resumeText,
      processing_status: 'completed',
      processing_error: null,
      ai_summary: output.evaluation_summary,
      ai_summary_evidence: groundedSummaryEvidence,
      ai_model: aiResult.model,
      ai_processed_at: new Date().toISOString(),
      match_percentage: matchPercentage,
      duplicate_of_application_id: duplicate.duplicateOfApplicationId,
      duplicate_reason: duplicate.reason,
      prompt_injection_flagged: injectionScan.flagged,
      prompt_injection_reasons: injectionScan.reasons,
    };

    let { error: finalErr } = await adminClient
      .from('applications')
      .update(updatePayload)
      .eq('id', applicationId);

    if (finalErr && /prompt_injection/i.test(finalErr.message)) {
      delete updatePayload.prompt_injection_flagged;
      delete updatePayload.prompt_injection_reasons;
      finalErr = (await adminClient.from('applications').update(updatePayload).eq('id', applicationId)).error;
    }

    if (finalErr) {
      throw new ResponseError('Failed to finalize resume screening results.', 500);
    }

    await adminClient.from('audit_events').insert({
      application_id: applicationId,
      actor_id: actorId,
      event_type: 'ai_screened',
      metadata: {
        model: aiResult.model,
        match_percentage: matchPercentage,
        skills_evaluated: matchRows.length,
        prompt_injection_flagged: injectionScan.flagged,
      },
    });

    return {
      application_id: applicationId,
      processing_status: 'completed',
      match_percentage: matchPercentage,
      model: aiResult.model,
      prompt_injection_flagged: injectionScan.flagged,
    };
  } catch (err) {
    const status = err instanceof ResponseError ? err.status : 500;
    const message =
      err instanceof ResponseError
        ? err.message
        : 'An unexpected error occurred during resume analysis.';

    if (status !== 401 && status !== 403 && status !== 404 && status !== 409 && status !== 429) {
      await adminClient
        .from('applications')
        .update({ processing_status: 'failed', processing_error: message })
        .eq('id', applicationId);
      await logSecurityEvent(adminClient, {
        event_type: 'ai_processing_failed',
        severity: 'low',
        actor_id: actorId,
        application_id: applicationId,
        ip_address: clientIp,
        details: { status },
      });
    }
    throw err;
  }
}
