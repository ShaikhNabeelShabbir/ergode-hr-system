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
-- 0004_security_hardening.sql
-- Production security hardening migration:
--   1. Prevent profile role self-escalation (privilege escalation fix)
--   2. Enforce immutable, actor-bound audit_events (anti-forgery)
--   3. Pin search_path on set_updated_at() trigger helper
--   4. Add prompt_injection audit columns on applications (decision-support flag only)
--   5. Add security_events table (service-role write, admin read)
--   6. Add distributed DB-backed rate_limits table + atomic check_rate_limit() RPC
--   7. Tighten Storage policies to require .pdf extension

-- ---------------------------------------------------------------------------
-- 1. Pin search_path on helper trigger function
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Prevent privilege escalation on public.profiles
-- ---------------------------------------------------------------------------
create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only service_role (backend) or existing admins may change a user's role
  if new.role is distinct from old.role then
    if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
      if not exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'admin'
      ) then
        raise exception 'Role modification is not permitted.'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_role_change on public.profiles;
create trigger profiles_prevent_role_change
  before update on public.profiles
  for each row execute function public.prevent_profile_role_change();

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role = 'recruiter');

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- 3. Immutable, actor-bound audit_events (prevent actor spoofing)
-- ---------------------------------------------------------------------------
drop policy if exists "Authenticated HR can insert audit events" on public.audit_events;
create policy "Authenticated HR can insert audit events"
  on public.audit_events for insert
  to authenticated
  with check (actor_id = auth.uid());

-- Explicitly no UPDATE or DELETE policies on audit_events (immutable log)

-- ---------------------------------------------------------------------------
-- 4. Prompt-injection oversight columns on applications (non-rejecting flag)
-- ---------------------------------------------------------------------------
alter table public.applications
  add column if not exists prompt_injection_flagged boolean not null default false,
  add column if not exists prompt_injection_reasons text[] not null default '{}'::text[];

-- ---------------------------------------------------------------------------
-- 5. Security Events Table (structured logging for suspicious activity)
--    Written by Edge Functions using service_role; readable only by admins.
-- ---------------------------------------------------------------------------
create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  severity text not null default 'medium'
    check (severity in ('low', 'medium', 'high', 'critical')),
  actor_id uuid references public.profiles (id) on delete set null,
  application_id uuid references public.applications (id) on delete set null,
  ip_address text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_security_events_type_created
  on public.security_events (event_type, created_at desc);

alter table public.security_events enable row level security;

drop policy if exists "Admins can view security events" on public.security_events;
create policy "Admins can view security events"
  on public.security_events for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );
-- No INSERT/UPDATE/DELETE policies for anon or authenticated (service_role only)

-- ---------------------------------------------------------------------------
-- 6. Distributed Rate Limiting Table + Atomic RPC (service_role only)
--    Works safely across concurrent Edge Function isolates.
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limits (
  bucket_key text primary key,
  window_start timestamptz not null,
  window_seconds integer not null check (window_seconds > 0),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.rate_limits enable row level security;
-- No policies for anon/authenticated: exclusively accessed via service_role RPC

create or replace function public.check_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_count integer;
begin
  -- Upsert atomically under row lock so concurrent requests cannot bypass limits
  insert into public.rate_limits as rl (bucket_key, window_start, window_seconds, request_count, updated_at)
  values (p_bucket_key, v_now, p_window_seconds, 1, v_now)
  on conflict (bucket_key) do update
  set
    window_start = case
      when rl.window_start + make_interval(secs => p_window_seconds) <= v_now then v_now
      else rl.window_start
    end,
    request_count = case
      when rl.window_start + make_interval(secs => p_window_seconds) <= v_now then 1
      else rl.request_count + 1
    end,
    window_seconds = p_window_seconds,
    updated_at = v_now
  returning rl.window_start, rl.request_count into v_window_start, v_count;

  -- Opportunistic cleanup of expired buckets (>24h old)
  delete from public.rate_limits
  where updated_at < v_now - interval '24 hours';

  return query
  select
    (v_count <= p_max_requests) as allowed,
    greatest(p_max_requests - v_count, 0) as remaining,
    (v_window_start + make_interval(secs => p_window_seconds)) as reset_at;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Tighten Storage upload policy to require .pdf extension
-- ---------------------------------------------------------------------------
drop policy if exists "Authenticated HR can upload resumes" on storage.objects;
create policy "Authenticated HR can upload resumes"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and lower(storage.extension(name)) = 'pdf'
    and name not like '%..%'
  );

-- ---------------------------------------------------------------------------
-- 8. Additional DB constraint checks for data integrity
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'applications_filename_len_chk'
  ) then
    alter table public.applications
      add constraint applications_filename_len_chk
      check (char_length(resume_filename) between 1 and 255);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'jobs_title_len_chk'
  ) then
    alter table public.jobs
      add constraint jobs_title_len_chk
      check (char_length(title) between 2 and 160);
  end if;
end $$;
-- 0005_api_idempotency.sql
-- Concurrency-safe idempotency store + performance indexes for /api/v1 REST endpoints.
-- Exclusively accessed by Edge Functions using service_role.

-- ---------------------------------------------------------------------------
-- 1. Idempotency Keys Table (24-hour TTL)
-- ---------------------------------------------------------------------------
create table if not exists public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  actor_id uuid not null references public.profiles (id) on delete cascade,
  operation text not null,
  request_hash text not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'failed')),
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  unique (actor_id, operation, idempotency_key)
);

create index if not exists idx_idempotency_expires_at
  on public.idempotency_keys (expires_at);

alter table public.idempotency_keys enable row level security;
-- No anon/authenticated policies: strictly service_role only

-- ---------------------------------------------------------------------------
-- 2. Atomic Claim RPC (prevents concurrent duplicate execution)
--    Returns state: 'claimed' | 'replayed' | 'in_progress' | 'hash_mismatch'
-- ---------------------------------------------------------------------------
create or replace function public.claim_idempotency_key(
  p_actor_id uuid,
  p_operation text,
  p_key text,
  p_request_hash text,
  p_ttl_seconds integer default 86400
)
returns table (
  state text,
  response_status integer,
  response_body jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.idempotency_keys%rowtype;
  v_now timestamptz := now();
begin
  -- Clean expired rows for this key first
  delete from public.idempotency_keys
  where expires_at < v_now;

  -- Attempt atomic claim
  insert into public.idempotency_keys (
    actor_id, operation, idempotency_key, request_hash, status, expires_at
  )
  values (
    p_actor_id, p_operation, p_key, p_request_hash, 'in_progress',
    v_now + make_interval(secs => greatest(p_ttl_seconds, 60))
  )
  on conflict (actor_id, operation, idempotency_key) do nothing;

  if found then
    return query select 'claimed'::text, null::integer, null::jsonb;
    return;
  end if;

  -- Key already exists — lock row and inspect hash + status
  select * into v_row
  from public.idempotency_keys
  where actor_id = p_actor_id
    and operation = p_operation
    and idempotency_key = p_key
  for update;

  if v_row.request_hash is distinct from p_request_hash then
    return query select 'hash_mismatch'::text, 409::integer, null::jsonb;
    return;
  end if;

  if v_row.status = 'completed' then
    return query select 'replayed'::text, v_row.response_status, v_row.response_body;
    return;
  end if;

  if v_row.status = 'failed' then
    -- Allow clean retry using the same key after a failed prior attempt
    update public.idempotency_keys
    set status = 'in_progress', response_status = null, response_body = null,
        expires_at = v_now + make_interval(secs => greatest(p_ttl_seconds, 60))
    where id = v_row.id;
    return query select 'claimed'::text, null::integer, null::jsonb;
    return;
  end if;

  return query select 'in_progress'::text, 409::integer, null::jsonb;
end;
$$;

create or replace function public.complete_idempotency_key(
  p_actor_id uuid,
  p_operation text,
  p_key text,
  p_status text,
  p_response_status integer,
  p_response_body jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.idempotency_keys
  set status = p_status,
      response_status = p_response_status,
      response_body = p_response_body
  where actor_id = p_actor_id
    and operation = p_operation
    and idempotency_key = p_key;
end;
$$;

revoke all on function public.claim_idempotency_key(uuid, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.complete_idempotency_key(uuid, text, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.claim_idempotency_key(uuid, text, text, text, integer) to service_role;
grant execute on function public.complete_idempotency_key(uuid, text, text, text, integer, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Additional Indexes for Server-Side Pagination, Filtering & Sorting
-- ---------------------------------------------------------------------------
create index if not exists idx_candidates_experience on public.candidates (years_experience);
create index if not exists idx_applications_match_pct on public.applications (match_percentage desc nulls last);
create index if not exists idx_applications_created_id on public.applications (created_at desc, id desc);
create index if not exists idx_jobs_status_created on public.jobs (status, created_at desc, id desc);
-- 0006_bonus_interview_questions.sql
-- Adds persistence for PRD Bonus Feature #1 (role-specific interview questions).
-- Note: Bonus #2 (duplicate columns) & Bonus #4 (weight columns) already exist in 0001_initial_schema.sql.

create table if not exists public.interview_questions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  category text not null
    check (category in ('technical', 'experience', 'gap_probe', 'behavioral')),
  target_skill text,
  question text not null check (char_length(question) between 5 and 800),
  what_to_listen_for text check (what_to_listen_for is null or char_length(what_to_listen_for) <= 800),
  evidence_context text check (evidence_context is null or char_length(evidence_context) <= 600),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_interview_questions_application_id
  on public.interview_questions (application_id, created_at asc);

alter table public.interview_questions enable row level security;

drop policy if exists "Authenticated HR can manage interview questions" on public.interview_questions;
create policy "Authenticated HR can manage interview questions"
  on public.interview_questions for all
  to authenticated
  using (true)
  with check (true);
