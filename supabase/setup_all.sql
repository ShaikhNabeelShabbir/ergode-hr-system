-- 0001_initial_schema.sql
-- Core schema for AI-Powered Resume Screening & Recruitment Platform
-- Shared HR workspace; strict human-in-the-loop auditability.

create extension if not exists "pgcrypto";

-- Helper trigger for automatic updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'recruiter' check (role in ('admin', 'recruiter')),
  created_at timestamptz not null default now()
);

-- 2. Job Openings
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles (id) on delete set null,
  title text not null,
  department text,
  location text,
  employment_type text not null default 'full_time'
    check (employment_type in ('full_time', 'part_time', 'contract', 'internship')),
  min_experience_years numeric(4, 1) not null default 0 check (min_experience_years >= 0),
  description text not null,
  status text not null default 'open' check (status in ('open', 'paused', 'closed')),
  required_weight integer not null default 75 check (required_weight >= 0 and required_weight <= 100),
  preferred_weight integer not null default 25 check (preferred_weight >= 0 and preferred_weight <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create index if not exists idx_jobs_status on public.jobs (status);
create index if not exists idx_jobs_created_at on public.jobs (created_at desc);

-- 3. Job Skill Requirements
create table if not exists public.job_skills (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  skill_name text not null,
  normalized_name text not null,
  priority text not null default 'required' check (priority in ('required', 'preferred')),
  weight numeric(4, 2) not null default 1.0 check (weight > 0),
  created_at timestamptz not null default now(),
  unique (job_id, normalized_name)
);

create index if not exists idx_job_skills_job_id on public.job_skills (job_id);
create index if not exists idx_job_skills_normalized on public.job_skills (normalized_name);

-- 4. Candidates
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles (id) on delete set null,
  full_name text,
  email text,
  phone text,
  location text,
  years_experience numeric(4, 1) check (years_experience is null or years_experience >= 0),
  current_title text,
  education_summary text,
  work_history jsonb not null default '[]'::jsonb,
  extracted_skills text[] not null default '{}'::text[],
  is_human_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger candidates_updated_at
  before update on public.candidates
  for each row execute function public.set_updated_at();

create index if not exists idx_candidates_skills_gin on public.candidates using gin (extracted_skills);
create index if not exists idx_candidates_email on public.candidates (lower(email));

-- 5. Applications (links candidate + job + resume file + AI review snapshot)
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  status text not null default 'new'
    check (status in ('new', 'in_review', 'interview', 'shortlisted', 'on_hold', 'not_proceeding')),
  resume_storage_path text not null,
  resume_filename text not null,
  resume_size_bytes integer not null check (resume_size_bytes > 0),
  resume_sha256 text not null,
  raw_resume_text text,
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'processing', 'completed', 'failed')),
  processing_error text,
  ai_summary text,
  ai_summary_evidence jsonb not null default '[]'::jsonb,
  ai_model text,
  ai_processed_at timestamptz,
  match_percentage numeric(5, 2) check (match_percentage is null or (match_percentage >= 0 and match_percentage <= 100)),
  -- Retained for optional future duplicate-detection bonus feature
  duplicate_of_application_id uuid references public.applications (id) on delete set null,
  duplicate_reason text,
  hr_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger applications_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

create index if not exists idx_applications_job_status on public.applications (job_id, status);
create index if not exists idx_applications_candidate_id on public.applications (candidate_id);
create index if not exists idx_applications_processing_status on public.applications (processing_status);
create index if not exists idx_applications_sha256 on public.applications (resume_sha256);
create index if not exists idx_applications_created_at on public.applications (created_at desc);

-- 6. Per-Requirement Skill Matches (with verbatim resume evidence + human overrides)
create table if not exists public.skill_matches (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  job_skill_id uuid not null references public.job_skills (id) on delete cascade,
  status text not null check (status in ('matched', 'partial', 'missing')),
  evidence_quote text,
  reasoning text,
  source text not null default 'ai' check (source in ('ai', 'human')),
  hr_note text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (application_id, job_skill_id)
);

create trigger skill_matches_updated_at
  before update on public.skill_matches
  for each row execute function public.set_updated_at();

create index if not exists idx_skill_matches_application_id on public.skill_matches (application_id);

-- 7. Audit Events (tracks uploads, AI runs, human corrections, overrides & status changes)
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_events_application_id on public.audit_events (application_id, created_at desc);
-- 0002_rls_and_storage.sql
-- Shared common HR workspace: all authenticated HR users can access workspace data.
-- Anonymous (unauthenticated) access is completely denied everywhere.

alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.job_skills enable row level security;
alter table public.candidates enable row level security;
alter table public.applications enable row level security;
alter table public.skill_matches enable row level security;
alter table public.audit_events enable row level security;

-- Profiles
create policy "Authenticated HR can view profiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

-- Jobs (shared workspace)
create policy "Authenticated HR can manage jobs"
  on public.jobs for all
  to authenticated
  using (true)
  with check (true);

-- Job Skills (shared workspace)
create policy "Authenticated HR can manage job skills"
  on public.job_skills for all
  to authenticated
  using (true)
  with check (true);

-- Candidates (shared workspace)
create policy "Authenticated HR can manage candidates"
  on public.candidates for all
  to authenticated
  using (true)
  with check (true);

-- Applications (shared workspace)
create policy "Authenticated HR can manage applications"
  on public.applications for all
  to authenticated
  using (true)
  with check (true);

-- Skill Matches (shared workspace)
create policy "Authenticated HR can manage skill matches"
  on public.skill_matches for all
  to authenticated
  using (true)
  with check (true);

-- Audit Events (append & read for authenticated HR)
create policy "Authenticated HR can view audit events"
  on public.audit_events for select
  to authenticated
  using (true);

create policy "Authenticated HR can insert audit events"
  on public.audit_events for insert
  to authenticated
  with check (true);

-- Private Storage bucket for PDF resumes (10 MB limit, PDF only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 10485760, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf'];

create policy "Authenticated HR can upload resumes"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'resumes');

create policy "Authenticated HR can read resumes"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'resumes');

create policy "Authenticated HR can delete resumes"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'resumes');
-- 0003_auth_profile_trigger.sql
-- Automatically creates a matching public.profiles row when a reviewer signs up.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    'recruiter'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
