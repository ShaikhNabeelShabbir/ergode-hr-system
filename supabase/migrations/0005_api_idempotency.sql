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
