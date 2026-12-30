import type {
  Application,
  ApplicationStatus,
  AuditEvent,
  Candidate,
  EmploymentType,
  Job,
  JobSkill,
  JobStatus,
  SkillMatch,
  SkillPriority,
} from '@/types/database';

export interface CreatorProfile {
  id: string;
  full_name: string | null;
  email: string | null;
}

export interface JobWithMeta extends Job {
  job_skills: JobSkill[];
  application_count: number;
  creator?: CreatorProfile | null;
}

export interface SkillMatchWithSkill extends SkillMatch {
  job_skills: JobSkill;
}

export interface ApplicationListItem extends Application {
  candidates: Candidate;
  jobs: Pick<Job, 'id' | 'title' | 'department' | 'location' | 'status' | 'required_weight' | 'preferred_weight'>;
  skill_matches: Pick<SkillMatch, 'id' | 'status' | 'source'>[];
  uploader?: CreatorProfile | null;
}

export interface ApplicationDetail extends Application {
  candidates: Candidate;
  jobs: Job & { job_skills: JobSkill[] };
  skill_matches: SkillMatchWithSkill[];
  uploader?: CreatorProfile | null;
  audit_events: (AuditEvent & { profiles?: { full_name: string | null; email: string | null } | null })[];
}

export interface CandidateFiltersState {
  search: string;
  jobId: string;
  status: ApplicationStatus | 'all';
  skill: string;
}

export interface JobFormInput {
  title: string;
  department: string;
  location: string;
  employment_type: EmploymentType;
  min_experience_years: number;
  description: string;
  status: JobStatus;
  skills: { skill_name: string; priority: SkillPriority }[];
}

export interface CandidateEditInput {
  full_name: string;
  email: string;
  phone: string;
  location: string;
  years_experience: number | null;
  current_title: string;
  education_summary: string;
  extracted_skills: string[];
}
