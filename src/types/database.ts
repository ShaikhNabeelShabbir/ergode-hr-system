export type JobStatus = 'open' | 'paused' | 'closed';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship';
export type SkillPriority = 'required' | 'preferred';
export type ApplicationStatus =
  | 'new'
  | 'in_review'
  | 'interview'
  | 'shortlisted'
  | 'on_hold'
  | 'not_proceeding';
export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type SkillMatchStatus = 'matched' | 'partial' | 'missing';
export type MatchSource = 'ai' | 'human';

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  role: 'admin' | 'recruiter';
  created_at: string;
}

export interface JobSkill {
  id: string;
  job_id: string;
  skill_name: string;
  normalized_name: string;
  priority: SkillPriority;
  weight: number;
  created_at: string;
}

export interface Job {
  id: string;
  created_by: string | null;
  title: string;
  department: string | null;
  location: string | null;
  employment_type: EmploymentType;
  min_experience_years: number;
  description: string;
  status: JobStatus;
  required_weight: number;
  preferred_weight: number;
  created_at: string;
  updated_at: string;
}

export interface WorkHistoryItem {
  company: string | null;
  role: string | null;
  dates: string | null;
  highlights: string[];
}

export interface SummaryEvidenceItem {
  point: string;
  quote: string | null;
}

export interface Candidate {
  id: string;
  created_by: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  years_experience: number | null;
  current_title: string | null;
  education_summary: string | null;
  work_history: WorkHistoryItem[];
  extracted_skills: string[];
  is_human_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface Application {
  id: string;
  job_id: string;
  candidate_id: string;
  created_by: string | null;
  status: ApplicationStatus;
  resume_storage_path: string;
  resume_filename: string;
  resume_size_bytes: number;
  resume_sha256: string;
  raw_resume_text: string | null;
  processing_status: ProcessingStatus;
  processing_error: string | null;
  ai_summary: string | null;
  ai_summary_evidence: SummaryEvidenceItem[];
  ai_model: string | null;
  ai_processed_at: string | null;
  match_percentage: number | null;
  duplicate_of_application_id: string | null;
  duplicate_reason: string | null;
  hr_notes: string | null;
  prompt_injection_flagged?: boolean;
  prompt_injection_reasons?: string[];
  created_at: string;
  updated_at: string;
}

export interface SkillMatch {
  id: string;
  application_id: string;
  job_skill_id: string;
  status: SkillMatchStatus;
  evidence_quote: string | null;
  reasoning: string | null;
  source: MatchSource;
  hr_note: string | null;
  updated_by: string | null;
  updated_at: string;
}

export type AuditEventType = string;
export type InterviewQuestionCategory = 'technical' | 'experience' | 'gap_probe' | 'behavioral';

export interface InterviewQuestion {
  id: string;
  application_id: string;
  category: InterviewQuestionCategory;
  target_skill: string | null;
  question: string;
  what_to_listen_for: string | null;
  evidence_context: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  application_id: string | null;
  actor_id: string | null;
  event_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
