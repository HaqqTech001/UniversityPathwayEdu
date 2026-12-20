-- Unified CBT foundation: external-provider practice and versioned scheduled papers.
-- This migration is additive. It does not alter or apply to any live database by itself.
-- Existing institution-authored assessments remain supported and separate.

create table if not exists public.upec_cbt_practice_sessions (
  id uuid primary key default gen_random_uuid(),
  student_account_id uuid not null references public.local_accounts(id) on delete restrict,
  mode text not null default 'practice'
    check (mode in ('practice','revision')),
  status text not null default 'active'
    check (status in ('active','paused','submitted','expired','abandoned')),
  timed boolean not null default false,
  question_count integer not null check (question_count between 1 and 500),
  duration_seconds integer,
  deadline_at timestamptz,
  paused_at timestamptz,
  accumulated_pause_seconds integer not null default 0
    check (accumulated_pause_seconds >= 0),
  question_snapshot jsonb not null,
  answers jsonb not null default '{}'::jsonb,
  subject_progress jsonb not null default '{}'::jsonb,
  current_question_index integer not null default 0
    check (current_question_index >= 0),
  score_summary jsonb,
  started_at timestamptz not null default now(),
  last_saved_at timestamptz not null default now(),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint upec_cbt_practice_timer_check check (
    (timed = false and duration_seconds is null and deadline_at is null)
    or
    (timed = true and duration_seconds between 60 and 86400 and deadline_at is not null)
  ),
  constraint upec_cbt_practice_pause_check check (
    (status = 'paused' and paused_at is not null)
    or
    (status <> 'paused' and paused_at is null)
  ),
  constraint upec_cbt_practice_submission_check check (
    (status in ('submitted','expired') and submitted_at is not null)
    or
    (status not in ('submitted','expired') and submitted_at is null)
  ),
  constraint upec_cbt_practice_answers_object check (jsonb_typeof(answers) = 'object'),
  constraint upec_cbt_practice_snapshot_array check (jsonb_typeof(question_snapshot) = 'array'),
  constraint upec_cbt_practice_subject_progress_object check (jsonb_typeof(subject_progress) = 'object')
);

create index if not exists upec_cbt_practice_student_history_idx
  on public.upec_cbt_practice_sessions(student_account_id, created_at desc);
create index if not exists upec_cbt_practice_active_idx
  on public.upec_cbt_practice_sessions(student_account_id, status)
  where status in ('active','paused');

-- One row per student/content identity prevents cross-provider repeats.
-- 'served' means shown to the student; 'attempted' means an answer was submitted.
create table if not exists public.upec_cbt_question_usage (
  id uuid primary key default gen_random_uuid(),
  student_account_id uuid not null references public.local_accounts(id) on delete restrict,
  content_fingerprint text not null check (content_fingerprint ~ '^sha256:[0-9a-f]{64}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  first_attempted_at timestamptz,
  last_attempted_at timestamptz,
  times_served integer not null default 1 check (times_served > 0),
  times_attempted integer not null default 0 check (times_attempted >= 0),
  provider_ids jsonb not null default '[]'::jsonb,
  last_session_id uuid references public.upec_cbt_practice_sessions(id) on delete set null,
  last_answered_session_id uuid references public.upec_cbt_practice_sessions(id) on delete set null,
  reservation_expires_at timestamptz,
  constraint upec_cbt_question_usage_unique unique(student_account_id, content_fingerprint),
  constraint upec_cbt_question_usage_provider_ids_array check (jsonb_typeof(provider_ids) = 'array')
);

create index if not exists upec_cbt_question_usage_student_attempted_idx
  on public.upec_cbt_question_usage(student_account_id, last_attempted_at desc)
  where times_attempted > 0;

-- External provider question papers are preflighted and versioned before publication.
-- Correct answers belong in this server-side snapshot and must never be sent to candidates
-- before the configured result/correction release policy permits it.
create table if not exists public.upec_cbt_exam_papers (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.upec_assessments(id) on delete restrict,
  version integer not null check (version > 0),
  status text not null default 'draft'
    check (status in ('draft','validated','published','retired')),
  exam_type text not null check (length(trim(exam_type)) between 2 and 40),
  provider_manifest jsonb not null default '[]'::jsonb,
  subject_manifest jsonb not null default '[]'::jsonb,
  question_snapshot jsonb not null,
  question_count integer not null check (question_count > 0),
  content_checksum text not null check (content_checksum ~ '^sha256:[0-9a-f]{64}$'),
  validation_report jsonb not null default '{}'::jsonb,
  validated_at timestamptz,
  published_at timestamptz,
  created_by uuid not null references public.local_accounts(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint upec_cbt_exam_paper_version_unique unique(assessment_id, version),
  constraint upec_cbt_exam_paper_snapshot_array check (jsonb_typeof(question_snapshot) = 'array'),
  constraint upec_cbt_exam_paper_provider_array check (jsonb_typeof(provider_manifest) = 'array'),
  constraint upec_cbt_exam_paper_subject_array check (jsonb_typeof(subject_manifest) = 'array'),
  constraint upec_cbt_exam_paper_validation_object check (jsonb_typeof(validation_report) = 'object'),
  constraint upec_cbt_exam_paper_publication_check check (
    (status <> 'published' or (validated_at is not null and published_at is not null))
  )
);

create unique index if not exists upec_cbt_exam_one_published_paper_idx
  on public.upec_cbt_exam_papers(assessment_id)
  where status = 'published';
create index if not exists upec_cbt_exam_paper_history_idx
  on public.upec_cbt_exam_papers(assessment_id, version desc);

alter table public.upec_assessments
  add column if not exists question_source text not null default 'institutional',
  add column if not exists interruption_grace_seconds integer not null default 0,
  add column if not exists auto_submit boolean not null default true,
  add column if not exists results_published_at timestamptz,
  add column if not exists result_release_policy text not null default 'manual';

alter table public.upec_assessments
  drop constraint if exists upec_assessment_question_source_check;
alter table public.upec_assessments
  add constraint upec_assessment_question_source_check
  check (question_source in ('institutional','external_provider'));

alter table public.upec_assessments
  drop constraint if exists upec_assessment_interruption_grace_check;
alter table public.upec_assessments
  add constraint upec_assessment_interruption_grace_check
  check (interruption_grace_seconds between 0 and 1800);

alter table public.upec_assessments
  drop constraint if exists upec_assessment_result_release_policy_check;
alter table public.upec_assessments
  add constraint upec_assessment_result_release_policy_check
  check (result_release_policy in ('manual','after_close','scheduled'));

alter table public.upec_assessment_attempts
  add column if not exists paper_id uuid references public.upec_cbt_exam_papers(id) on delete restrict,
  add column if not exists current_question_index integer not null default 0,
  add column if not exists subject_progress jsonb not null default '{}'::jsonb,
  add column if not exists last_saved_at timestamptz not null default now(),
  add column if not exists interruption_count integer not null default 0,
  add column if not exists accumulated_grace_seconds integer not null default 0;

alter table public.upec_assessment_attempts
  drop constraint if exists upec_assessment_attempt_progress_check;
alter table public.upec_assessment_attempts
  add constraint upec_assessment_attempt_progress_check
  check (
    current_question_index >= 0
    and interruption_count >= 0
    and accumulated_grace_seconds >= 0
    and jsonb_typeof(subject_progress) = 'object'
  );

create table if not exists public.upec_cbt_attempt_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.upec_assessment_attempts(id) on delete cascade,
  event_type text not null check (event_type in (
    'heartbeat','answer_saved','question_changed','subject_changed',
    'connection_lost','connection_restored','tab_focus_lost',
    'camera_started','camera_stopped','screen_share_started','screen_share_stopped',
    'grace_applied','auto_submitted','submitted'
  )),
  event_data jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  constraint upec_cbt_attempt_event_data_object check (jsonb_typeof(event_data) = 'object')
);

create index if not exists upec_cbt_attempt_events_attempt_time_idx
  on public.upec_cbt_attempt_events(attempt_id, occurred_at desc);

alter table public.upec_cbt_practice_sessions enable row level security;
alter table public.upec_cbt_question_usage enable row level security;
alter table public.upec_cbt_exam_papers enable row level security;
alter table public.upec_cbt_attempt_events enable row level security;

revoke all on public.upec_cbt_practice_sessions from anon, authenticated;
revoke all on public.upec_cbt_question_usage from anon, authenticated;
revoke all on public.upec_cbt_exam_papers from anon, authenticated;
revoke all on public.upec_cbt_attempt_events from anon, authenticated;


-- A reservation is temporary and session-scoped. An unanswered question can
-- be offered again after the prior session ends; an answered question remains
-- excluded from ordinary practice until the student deliberately chooses revision.
create or replace function public.upec_reserve_practice_questions(
  p_student uuid,
  p_session uuid,
  p_questions jsonb
) returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  item jsonb;
  reserved_count integer := 0;
  changed integer := 0;
begin
  if jsonb_typeof(p_questions) <> 'array' then
    raise exception 'Question reservations must be an array';
  end if;

  for item in select value from jsonb_array_elements(p_questions)
  loop
    if coalesce(item->>'content_fingerprint','') !~ '^sha256:[0-9a-f]{64}$' then
      raise exception 'Invalid question fingerprint';
    end if;

    insert into public.upec_cbt_question_usage (
      student_account_id, content_fingerprint, provider_ids,
      last_session_id, reservation_expires_at
    ) values (
      p_student,
      item->>'content_fingerprint',
      coalesce(item->'provider_ids','[]'::jsonb),
      p_session,
      now() + interval '2 hours'
    )
    on conflict (student_account_id, content_fingerprint) do update
      set last_session_id = excluded.last_session_id,
          reservation_expires_at = excluded.reservation_expires_at,
          last_seen_at = now(),
          times_served = public.upec_cbt_question_usage.times_served + 1,
          provider_ids = (
            select coalesce(jsonb_agg(distinct value), '[]'::jsonb)
            from jsonb_array_elements(
              public.upec_cbt_question_usage.provider_ids || excluded.provider_ids
            )
          )
      where public.upec_cbt_question_usage.last_attempted_at is null
        and (
          public.upec_cbt_question_usage.reservation_expires_at is null
          or public.upec_cbt_question_usage.reservation_expires_at <= now()
          or public.upec_cbt_question_usage.last_session_id = p_session
        );

    get diagnostics changed = row_count;
    if changed = 0 then
      raise exception 'One or more questions have already been attempted or reserved';
    end if;
    reserved_count := reserved_count + 1;
  end loop;
  return reserved_count;
end;
$$;

create or replace function public.upec_record_practice_answer(
  p_student uuid,
  p_session uuid,
  p_fingerprint text,
  p_provider_ids jsonb default '[]'::jsonb
) returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(p_fingerprint,'') !~ '^sha256:[0-9a-f]{64}$' then
    raise exception 'Invalid question fingerprint';
  end if;

  insert into public.upec_cbt_question_usage (
    student_account_id, content_fingerprint, first_attempted_at,
    last_attempted_at, times_attempted, last_session_id,
    reservation_expires_at, provider_ids
  ) values (
    p_student, p_fingerprint, now(), now(), 1, p_session, null,
    coalesce(p_provider_ids,'[]'::jsonb)
  )
  on conflict (student_account_id, content_fingerprint) do update
    set first_attempted_at = coalesce(public.upec_cbt_question_usage.first_attempted_at, now()),
        last_attempted_at = case when public.upec_cbt_question_usage.last_answered_session_id = p_session then public.upec_cbt_question_usage.last_attempted_at else now() end,
        times_attempted = public.upec_cbt_question_usage.times_attempted + case when public.upec_cbt_question_usage.last_answered_session_id = p_session then 0 else 1 end,
        last_session_id = p_session,
        last_answered_session_id = p_session,
        reservation_expires_at = null,
        provider_ids = (
          select coalesce(jsonb_agg(distinct value), '[]'::jsonb)
          from jsonb_array_elements(
            public.upec_cbt_question_usage.provider_ids || excluded.provider_ids
          )
        );
end;
$$;

revoke all on function public.upec_reserve_practice_questions(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.upec_record_practice_answer(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.upec_reserve_practice_questions(uuid, uuid, jsonb) to service_role;
grant execute on function public.upec_record_practice_answer(uuid, uuid, text, jsonb) to service_role;

