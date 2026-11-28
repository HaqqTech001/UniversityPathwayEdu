-- Complete the institutional CBT delivery and monitoring schema.
-- The student and staff portals already read/write these controls and telemetry fields.

alter table public.upec_assessments
  add column if not exists shuffle_questions boolean not null default false,
  add column if not exists shuffle_options boolean not null default false,
  add column if not exists hide_score_until_closed boolean not null default false;

create table if not exists public.upec_assessment_telemetry (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.upec_assessment_attempts(id) on delete cascade,
  last_heartbeat_at timestamptz not null default now(),
  tab_focus_lost_count integer not null default 0 check (tab_focus_lost_count >= 0),
  current_question_index integer check (
    current_question_index is null or current_question_index between 0 and 99
  )
);

create unique index if not exists upec_assessment_telemetry_attempt_id_uidx
  on public.upec_assessment_telemetry (attempt_id);

create index if not exists upec_assessment_telemetry_heartbeat_idx
  on public.upec_assessment_telemetry (last_heartbeat_at desc);

alter table public.upec_assessment_telemetry enable row level security;
revoke all on public.upec_assessment_telemetry from anon, authenticated;
