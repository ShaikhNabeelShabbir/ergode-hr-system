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
