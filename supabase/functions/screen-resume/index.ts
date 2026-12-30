import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { requireAuthenticatedUser, ResponseError } from '../_shared/auth.ts';
import { extractPdfText } from '../_shared/pdf.ts';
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

// ---------------------------------------------------------------------------
// Authenticated Resume Screening Pipeline (Supabase Edge Function — Deno)
// Flow: verify JWT -> load job/skills -> download private PDF -> extract text
//       -> call OpenRouter -> validate JSON with Zod -> save results & audit
// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return jsonResponse({ data: null, error: 'Method not allowed' }, 405, req);
  }

  let applicationId: string | null = null;
  let adminClientRef: Awaited<ReturnType<typeof requireAuthenticatedUser>>['adminClient'] | null =
    null;

  try {
    // Region 1: Verify caller JWT and initialize admin DB/Storage client
    const { user, adminClient } = await requireAuthenticatedUser(req);
    adminClientRef = adminClient;

    // Region 2: Validate request body (`application_id` UUID)
    const rawBody = await req.json().catch(() => null);
    const parsedReq = ScreenResumeRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      throw new ResponseError('Invalid request payload: application_id must be a valid UUID.', 400);
    }
    applicationId = parsedReq.data.application_id;

    // Region 3: Load application, parent job details, and skill requirements
    const { data: app, error: appErr } = await adminClient
      .from('applications')
      .select(
        `
        id,
        job_id,
        candidate_id,
        resume_storage_path,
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

    const job = Array.isArray(app.jobs) ? app.jobs[0] : app.jobs;
    const jobSkills: JobSkillRow[] = Array.isArray(job.job_skills) ? job.job_skills : [];

    // Mark as processing
    await adminClient
      .from('applications')
      .update({ processing_status: 'processing', processing_error: null })
      .eq('id', applicationId);

    // Region 4: Download resume PDF from private Storage & extract text server-side
    const { data: fileBlob, error: downloadErr } = await adminClient.storage
      .from('resumes')
      .download(app.resume_storage_path);

    if (downloadErr || !fileBlob) {
      throw new ResponseError('Could not retrieve the uploaded PDF from secure storage.', 500);
    }

    const pdfBytes = new Uint8Array(await fileBlob.arrayBuffer());
    const resumeText = await extractPdfText(pdfBytes);

    // Region 5: Build prompt-injection-safe prompt & call OpenRouter (server-side only)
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
      resumeText,
    );

    const aiResult = await callOpenRouterJson(RESUME_SCREENING_SYSTEM_PROMPT, userPrompt);

    // Region 6: Parse & strictly validate LLM JSON response with Zod before DB writes
    let jsonParsed: unknown;
    try {
      jsonParsed = JSON.parse(aiResult.content);
    } catch {
      throw new ResponseError(
        'AI response was not valid JSON. Please retry analysis.',
        502,
      );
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

    // Region 7: Persist extracted candidate profile (always starts unverified for HR review)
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
          new Set(
            output.candidate.extracted_skills
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        ),
        is_human_verified: false,
      })
      .eq('id', app.candidate_id);

    if (candErr) {
      console.error('Candidate update failed:', candErr);
      throw new ResponseError('Failed to save extracted candidate details.', 500);
    }

    // Region 8: Map AI matches back to `job_skills` rows and compute deterministic score
    const aiMatchMap = new Map(
      output.skill_matches.map((m) => [m.skill_name.trim().toLowerCase(), m]),
    );

    const matchRows = jobSkills.map((js) => {
      const hit = aiMatchMap.get(js.normalized_name) ?? aiMatchMap.get(js.skill_name.trim().toLowerCase());
      return {
        application_id: applicationId!,
        job_skill_id: js.id,
        status: hit?.status ?? 'missing',
        evidence_quote: hit && hit.status !== 'missing' ? hit.evidence_quote : null,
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
        console.error('Skill matches upsert failed:', matchErr);
        throw new ResponseError('Failed to save skill alignment results.', 500);
      }
    }

    // Compute deterministic match percentage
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

    // Region 9: Finalize application snapshot & record audit trail event
    const { error: finalErr } = await adminClient
      .from('applications')
      .update({
        raw_resume_text: resumeText,
        processing_status: 'completed',
        processing_error: null,
        ai_summary: output.evaluation_summary,
        ai_summary_evidence: output.summary_evidence,
        ai_model: aiResult.model,
        ai_processed_at: new Date().toISOString(),
        match_percentage: matchPercentage,
      })
      .eq('id', applicationId);

    if (finalErr) {
      console.error('Application finalize failed:', finalErr);
      throw new ResponseError('Failed to finalize resume screening results.', 500);
    }

    // Audit event
    await adminClient.from('audit_events').insert({
      application_id: applicationId,
      actor_id: user.id,
      event_type: 'ai_screened',
      metadata: {
        model: aiResult.model,
        match_percentage: matchPercentage,
        skills_evaluated: matchRows.length,
      },
    });

    return jsonResponse(
      {
        data: {
          application_id: applicationId,
          processing_status: 'completed',
          match_percentage: matchPercentage,
          model: aiResult.model,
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
      console.error('screen-resume unhandled error:', err);
    }

    if (applicationId && adminClientRef) {
      await adminClientRef
        .from('applications')
        .update({
          processing_status: 'failed',
          processing_error: message,
        })
        .eq('id', applicationId);
    }

    return jsonResponse({ data: null, error: message }, status, req);
  }
});
