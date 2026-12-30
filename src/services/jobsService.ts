import { supabase } from '@/lib/supabase';
import { calculateMatchPercentage } from '@/lib/scoring';
import type { JobFormInput, JobWithMeta } from '@/types/domain';
import type { Job, JobSkill, JobStatus, SkillMatchStatus, SkillPriority } from '@/types/database';

function normalizeSkill(name: string): string {
  return name.trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// Jobs Data Service
// Manages job openings and `job_skills` requirements inside the shared HR workspace.
// ---------------------------------------------------------------------------

/** Lists all job openings with sorted skill requirements and applicant counts. */
export async function listJobs(): Promise<JobWithMeta[]> {
  const { data: jobs, error } = await supabase
    .from('jobs')
    .select(
      `
      *,
      job_skills (*),
      applications (id),
      creator:profiles!jobs_created_by_fkey (id, full_name, email)
    `,
    )
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (jobs ?? []).map((row) => {
    const applications = Array.isArray(row.applications) ? row.applications : [];
    const jobSkills = Array.isArray(row.job_skills) ? (row.job_skills as JobSkill[]) : [];
    return {
      ...(row as unknown as Job),
      job_skills: [...jobSkills].sort((a, b) => {
        if (a.priority === b.priority) return a.skill_name.localeCompare(b.skill_name);
        return a.priority === 'required' ? -1 : 1;
      }),
      application_count: applications.length,
    };
  });
}

export async function getJobById(jobId: string): Promise<JobWithMeta> {
  const { data, error } = await supabase
    .from('jobs')
    .select(
      `
      *,
      job_skills (*),
      applications (id),
      creator:profiles!jobs_created_by_fkey (id, full_name, email)
    `,
    )
    .eq('id', jobId)
    .single();

  if (error || !data) throw new Error(error?.message ?? 'Job opening not found.');

  const applications = Array.isArray(data.applications) ? data.applications : [];
  const jobSkills = Array.isArray(data.job_skills) ? (data.job_skills as JobSkill[]) : [];

  return {
    ...(data as unknown as Job),
    job_skills: [...jobSkills].sort((a, b) => {
      if (a.priority === b.priority) return a.skill_name.localeCompare(b.skill_name);
      return a.priority === 'required' ? -1 : 1;
    }),
    application_count: applications.length,
  };
}

export async function createJob(input: JobFormInput, userId: string): Promise<JobWithMeta> {
  const { data: job, error: jobErr } = await supabase
    .from('jobs')
    .insert({
      created_by: userId,
      title: input.title.trim(),
      department: input.department.trim() || null,
      location: input.location.trim() || null,
      employment_type: input.employment_type,
      min_experience_years: input.min_experience_years,
      description: input.description.trim(),
      status: input.status,
    })
    .select()
    .single();

  if (jobErr || !job) throw new Error(jobErr?.message ?? 'Failed to create job opening.');

  // Deduplicate skills by normalized name (required takes precedence)
  const skillMap = new Map<string, { skill_name: string; priority: 'required' | 'preferred' }>();
  for (const s of input.skills) {
    const key = normalizeSkill(s.skill_name);
    if (!key) continue;
    const existing = skillMap.get(key);
    if (!existing || (existing.priority === 'preferred' && s.priority === 'required')) {
      skillMap.set(key, { skill_name: s.skill_name.trim(), priority: s.priority });
    }
  }

  const skillRows = Array.from(skillMap.entries()).map(([normalized_name, val]) => ({
    job_id: job.id,
    skill_name: val.skill_name,
    normalized_name,
    priority: val.priority,
    weight: 1.0,
  }));

  if (skillRows.length > 0) {
    const { error: skillErr } = await supabase.from('job_skills').insert(skillRows);
    if (skillErr) throw new Error(skillErr.message);
  }

  return getJobById(job.id);
}

/**
 * Updates a job and diffs `job_skills` in place (instead of wiping & recreating)
 * so existing `skill_matches` foreign-key rows on applicants remain intact.
 */
export async function updateJob(jobId: string, input: JobFormInput): Promise<JobWithMeta> {
  const { error: jobErr } = await supabase
    .from('jobs')
    .update({
      title: input.title.trim(),
      department: input.department.trim() || null,
      location: input.location.trim() || null,
      employment_type: input.employment_type,
      min_experience_years: input.min_experience_years,
      description: input.description.trim(),
      status: input.status,
    })
    .eq('id', jobId);

  if (jobErr) throw new Error(jobErr.message);

  // Sync skills carefully so existing skill_matches FK rows aren't unnecessarily wiped
  const { data: existingSkills, error: fetchErr } = await supabase
    .from('job_skills')
    .select('*')
    .eq('job_id', jobId);

  if (fetchErr) throw new Error(fetchErr.message);

  const existingByNorm = new Map(
    (existingSkills ?? []).map((s) => [s.normalized_name as string, s as JobSkill]),
  );

  const desiredMap = new Map<string, { skill_name: string; priority: 'required' | 'preferred' }>();
  for (const s of input.skills) {
    const key = normalizeSkill(s.skill_name);
    if (!key) continue;
    const prev = desiredMap.get(key);
    if (!prev || (prev.priority === 'preferred' && s.priority === 'required')) {
      desiredMap.set(key, { skill_name: s.skill_name.trim(), priority: s.priority });
    }
  }

  // Delete removed skills
  const toDeleteIds = Array.from(existingByNorm.entries())
    .filter(([norm]) => !desiredMap.has(norm))
    .map(([, row]) => row.id);

  if (toDeleteIds.length > 0) {
    const { error } = await supabase.from('job_skills').delete().in('id', toDeleteIds);
    if (error) throw new Error(error.message);
  }

  // Insert new or update priority/label for existing
  for (const [norm, val] of desiredMap.entries()) {
    const existing = existingByNorm.get(norm);
    if (!existing) {
      const { error } = await supabase.from('job_skills').insert({
        job_id: jobId,
        skill_name: val.skill_name,
        normalized_name: norm,
        priority: val.priority,
        weight: 1.0,
      });
      if (error) throw new Error(error.message);
    } else if (existing.priority !== val.priority || existing.skill_name !== val.skill_name) {
      const { error } = await supabase
        .from('job_skills')
        .update({ skill_name: val.skill_name, priority: val.priority })
        .eq('id', existing.id);
      if (error) throw new Error(error.message);
    }
  }

  return getJobById(jobId);
}

/** Updates only the status of a job opening (inline change without full edit dialog). */
export async function updateJobStatus(jobId: string, status: JobStatus): Promise<void> {
  const { error } = await supabase
    .from('jobs')
    .update({ status })
    .eq('id', jobId);
  if (error) throw new Error(error.message);
}

/**
 * Updates required/preferred skill-match weights and deterministically
 * recalculates `match_percentage` for every applicant on this job.
 */
export async function updateJobWeights(
  jobId: string,
  requiredWeight: number,
  preferredWeight: number,
): Promise<number> {
  const { error: jobErr } = await supabase
    .from('jobs')
    .update({ required_weight: requiredWeight, preferred_weight: preferredWeight })
    .eq('id', jobId);
  if (jobErr) throw new Error(jobErr.message);

  const { data: apps, error: appsErr } = await supabase
    .from('applications')
    .select('id, skill_matches (status, job_skills (priority, weight))')
    .eq('job_id', jobId);
  if (appsErr) throw new Error(appsErr.message);

  let updatedCount = 0;
  for (const app of apps ?? []) {
    const matches = Array.isArray(app.skill_matches) ? app.skill_matches : [];
    if (matches.length === 0) continue;
    const scoreRows = matches.map((m) => {
      const js = Array.isArray(m.job_skills) ? m.job_skills[0] : m.job_skills;
      return {
        priority: (js?.priority ?? 'required') as SkillPriority,
        weight: Number(js?.weight ?? 1),
        status: m.status as SkillMatchStatus,
      };
    });
    const newPct = calculateMatchPercentage(scoreRows, requiredWeight, preferredWeight);
    const { error } = await supabase
      .from('applications')
      .update({ match_percentage: newPct })
      .eq('id', app.id);
    if (!error) updatedCount += 1;
  }

  return updatedCount;
}

export async function deleteJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('jobs').delete().eq('id', jobId);
  if (error) throw new Error(error.message);
}
