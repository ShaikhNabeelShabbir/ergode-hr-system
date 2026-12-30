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
