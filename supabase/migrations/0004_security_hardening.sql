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
