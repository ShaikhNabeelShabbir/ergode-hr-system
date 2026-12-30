import { supabase } from '@/lib/supabase';
import { calculateMatchPercentage } from '@/lib/scoring';
import { uploadResumePdf } from '@/services/resumesService';
import type {
  ApplicationDetail,
  ApplicationListItem,
  CandidateEditInput,
  CandidateFiltersState,
} from '@/types/domain';
import type { ApplicationStatus, SkillMatchStatus } from '@/types/database';

// ---------------------------------------------------------------------------
// Applications Data Service
// Centralizes Supabase queries for applications, candidate edits, manual skill
// overrides (with deterministic match recalculation), and audit trail logging.
// ---------------------------------------------------------------------------

/** Lists applications filtered by job/status server-side and keyword/skill client-side. */
export async function listApplications(
  filters?: Partial<CandidateFiltersState>,
): Promise<ApplicationListItem[]> {
  let query = supabase
    .from('applications')
    .select(
      `
      *,
      candidates (*),
      jobs (id, title, department, location, status, required_weight, preferred_weight),
      skill_matches (id, status, source),
      uploader:profiles!applications_created_by_fkey (id, full_name, email)
    `,
    )
    .order('created_at', { ascending: false });

  if (filters?.jobId && filters.jobId !== 'all') {
    query = query.eq('job_id', filters.jobId);
  }
  if (filters?.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  let items = (data ?? []) as unknown as ApplicationListItem[];

  // Client-side refinement for free-text & skill search across joined candidate/job fields
  const search = filters?.search?.trim().toLowerCase() ?? '';
  if (search) {
    items = items.filter((app) => {
      const c = app.candidates;
      const hay = [
        c?.full_name,
        c?.email,
        c?.current_title,
        c?.location,
        app.resume_filename,
        app.jobs?.title,
        app.ai_summary,
        ...(c?.extracted_skills ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(search);
    });
  }

  const skill = filters?.skill?.trim().toLowerCase() ?? '';
  if (skill && skill !== 'all') {
    items = items.filter((app) =>
      (app.candidates?.extracted_skills ?? []).some((s) => s.toLowerCase().includes(skill)),
    );
  }

  return items;
}

/** Fetches a single application with candidate, job skills, evidence matches, and audit log. */
export async function getApplicationDetail(applicationId: string): Promise<ApplicationDetail> {
  const { data, error } = await supabase
    .from('applications')
    .select(
      `
      *,
      candidates (*),
      jobs (
        *,
        job_skills (*)
      ),
      skill_matches (
        *,
        job_skills (*)
      ),
      uploader:profiles!applications_created_by_fkey (id, full_name, email),
      audit_events (
        *,
        profiles (full_name, email)
      )
    `,
    )
    .eq('id', applicationId)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Application not found.');
  }

  const detail = data as unknown as ApplicationDetail;
  detail.skill_matches = [...(detail.skill_matches ?? [])].sort((a, b) => {
    const order = { matched: 0, partial: 1, missing: 2 };
    const pA = a.job_skills?.priority === 'required' ? 0 : 1;
    const pB = b.job_skills?.priority === 'required' ? 0 : 1;
    if (pA !== pB) return pA - pB;
    return order[a.status] - order[b.status];
  });

  detail.audit_events = [...(detail.audit_events ?? [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return detail;
}

/** Uploads a PDF privately, inserts candidate + pending application rows, and logs upload. */
export async function createApplicationFromPdf(
  file: File,
  jobId: string,
  userId: string,
): Promise<{ applicationId: string; candidateId: string }> {
  const uploaded = await uploadResumePdf(file, userId);

  const fallbackName = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();

  const { data: candidate, error: candErr } = await supabase
    .from('candidates')
    .insert({
      created_by: userId,
      full_name: fallbackName || 'Pending Extraction',
      is_human_verified: false,
    })
    .select('id')
    .single();

  if (candErr || !candidate) {
    throw new Error(candErr?.message ?? 'Failed to create candidate record.');
  }

  const { data: application, error: appErr } = await supabase
    .from('applications')
    .insert({
      job_id: jobId,
      candidate_id: candidate.id,
      created_by: userId,
      status: 'new',
      resume_storage_path: uploaded.storagePath,
      resume_filename: uploaded.filename,
      resume_size_bytes: uploaded.sizeBytes,
      resume_sha256: uploaded.sha256,
      processing_status: 'pending',
    })
    .select('id')
    .single();

  if (appErr || !application) {
    throw new Error(appErr?.message ?? 'Failed to create application record.');
  }

  await supabase.from('audit_events').insert({
    application_id: application.id,
    actor_id: userId,
    event_type: 'resume_uploaded',
    metadata: { filename: uploaded.filename, size_bytes: uploaded.sizeBytes },
  });

  return { applicationId: application.id, candidateId: candidate.id };
}

export async function updateApplicationStatus(
  applicationId: string,
  status: ApplicationStatus,
  previousStatus: ApplicationStatus,
  userId: string,
): Promise<void> {
  const { error } = await supabase
    .from('applications')
    .update({ status })
    .eq('id', applicationId);

  if (error) throw new Error(error.message);

  await supabase.from('audit_events').insert({
    application_id: applicationId,
    actor_id: userId,
    event_type: 'status_changed',
    metadata: { from: previousStatus, to: status },
  });
}

export async function updateHrNotes(applicationId: string, hrNotes: string): Promise<void> {
  const { error } = await supabase
    .from('applications')
    .update({ hr_notes: hrNotes.trim() || null })
    .eq('id', applicationId);

  if (error) throw new Error(error.message);
}

/** Saves HR corrections to extracted candidate fields and marks profile Human-Verified. */
export async function updateCandidateFields(
  candidateId: string,
  applicationId: string,
  input: CandidateEditInput,
  userId: string,
): Promise<void> {
  const { error } = await supabase
    .from('candidates')
    .update({
      full_name: input.full_name.trim() || null,
      email: input.email.trim() || null,
      phone: input.phone.trim() || null,
      location: input.location.trim() || null,
      years_experience: input.years_experience,
      current_title: input.current_title.trim() || null,
      education_summary: input.education_summary.trim() || null,
      extracted_skills: Array.from(
        new Set(input.extracted_skills.map((s) => s.trim()).filter(Boolean)),
      ),
      is_human_verified: true,
    })
    .eq('id', candidateId);

  if (error) throw new Error(error.message);

  await supabase.from('audit_events').insert({
    application_id: applicationId,
    actor_id: userId,
    event_type: 'field_corrected',
    metadata: { verified_by_human: true },
  });
}

/** Applies a human skill-match override, recalculates match %, and records an audit event. */
export async function overrideSkillMatch(params: {
  skillMatchId: string;
  applicationId: string;
  skillName: string;
  previousStatus: SkillMatchStatus;
  newStatus: SkillMatchStatus;
  hrNote: string;
  userId: string;
  allMatchesForScore: {
    id: string;
    priority: 'required' | 'preferred';
    weight: number;
    status: SkillMatchStatus;
  }[];
  requiredWeightPct: number;
  preferredWeightPct: number;
}): Promise<number | null> {
  const { error } = await supabase
    .from('skill_matches')
    .update({
      status: params.newStatus,
      source: 'human',
      hr_note: params.hrNote.trim() || null,
      updated_by: params.userId,
    })
    .eq('id', params.skillMatchId);

  if (error) throw new Error(error.message);

  const updatedScoreRows = params.allMatchesForScore.map((m) =>
    m.id === params.skillMatchId ? { ...m, status: params.newStatus } : m,
  );
  const newPct = calculateMatchPercentage(
    updatedScoreRows,
    params.requiredWeightPct,
    params.preferredWeightPct,
  );

  await supabase
    .from('applications')
    .update({ match_percentage: newPct })
    .eq('id', params.applicationId);

  await supabase.from('audit_events').insert({
    application_id: params.applicationId,
    actor_id: params.userId,
    event_type: 'skill_overridden',
    metadata: {
      skill: params.skillName,
      from: params.previousStatus,
      to: params.newStatus,
      match_percentage: newPct,
    },
  });

  return newPct;
}

export async function deleteApplication(applicationId: string, storagePath: string): Promise<void> {
  await supabase.storage.from('resumes').remove([storagePath]).catch(() => undefined);
  const { error } = await supabase.from('applications').delete().eq('id', applicationId);
  if (error) throw new Error(error.message);
}
