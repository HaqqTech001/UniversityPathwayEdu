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
          public.upec_cbt_question_usage.last_session_id = p_session
          or not exists (
            select 1 from public.upec_cbt_practice_sessions prior_session
            where prior_session.id = public.upec_cbt_question_usage.last_session_id
              and (
                prior_session.status = 'paused'
                or (
                  prior_session.status = 'active'
                  and (not prior_session.timed or prior_session.deadline_at > now())
                )
              )
          )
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




-- Atomically merge autosaved answers and record question usage. This prevents
-- concurrent tabs/devices from overwriting each other's answer JSON.
create or replace function public.upec_save_practice_progress(
  p_student uuid,
  p_session uuid,
  p_question_id text,
  p_answer text,
  p_question_index integer
) returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  current_session public.upec_cbt_practice_sessions%rowtype;
  saved_answers jsonb;
  saved_question jsonb;
begin
  select * into current_session
  from public.upec_cbt_practice_sessions
  where id = p_session and student_account_id = p_student
  for update;

  if not found then raise exception 'Practice session not found'; end if;
  if current_session.status <> 'active' then raise exception 'Practice session is not active'; end if;
  if current_session.timed and current_session.deadline_at <= now() then
    raise exception 'Practice time has expired';
  end if;
  if p_question_index < 0 or p_question_index >= current_session.question_count then
    raise exception 'Invalid question position';
  end if;

  select item into saved_question
  from jsonb_array_elements(current_session.question_snapshot) as question_items(item)
  where item->>'id' = p_question_id
  limit 1;

  if saved_question is null then raise exception 'Question does not belong to this session'; end if;
  if p_answer is not null and (
    p_answer not in ('A','B','C','D')
    or not (saved_question->'options' ? p_answer)
  ) then raise exception 'Invalid answer option'; end if;

  saved_answers := current_session.answers;
  if p_answer is not null then
    saved_answers := jsonb_set(saved_answers, array[p_question_id], to_jsonb(p_answer), true);

    insert into public.upec_cbt_question_usage (
      student_account_id, content_fingerprint, first_attempted_at,
      last_attempted_at, times_attempted, last_session_id,
      last_answered_session_id, reservation_expires_at, provider_ids
    ) values (
      p_student, p_question_id, now(), now(), 1, p_session, p_session, null,
      coalesce(saved_question->'providerIds','[]'::jsonb)
    )
    on conflict (student_account_id, content_fingerprint) do update
      set first_attempted_at = coalesce(public.upec_cbt_question_usage.first_attempted_at, now()),
          last_attempted_at = case
            when public.upec_cbt_question_usage.last_answered_session_id = p_session
              then public.upec_cbt_question_usage.last_attempted_at else now() end,
          times_attempted = public.upec_cbt_question_usage.times_attempted
            + case when public.upec_cbt_question_usage.last_answered_session_id = p_session then 0 else 1 end,
          last_session_id = p_session,
          last_answered_session_id = p_session,
          reservation_expires_at = null,
          provider_ids = (
            select coalesce(jsonb_agg(distinct value), '[]'::jsonb)
            from jsonb_array_elements(
              public.upec_cbt_question_usage.provider_ids
              || coalesce(saved_question->'providerIds','[]'::jsonb)
            )
          );
  end if;

  update public.upec_cbt_practice_sessions
  set answers = saved_answers,
      current_question_index = p_question_index,
      subject_progress = (
        select coalesce(jsonb_object_agg(subject, jsonb_build_object(
          'total', total, 'answered', answered, 'completed', answered >= total
        )), '{}'::jsonb)
        from (
          select item->>'subject' as subject, count(*)::integer as total,
            count(*) filter (where saved_answers ? (item->>'id'))::integer as answered
          from jsonb_array_elements(current_session.question_snapshot) as question_items(item)
          group by item->>'subject'
        ) progress_rows
      ),
      last_saved_at = now(),
      updated_at = now()
  where id = p_session and student_account_id = p_student;

  return jsonb_build_object('answers', saved_answers, 'savedAt', now());
end;
$$;

revoke all on function public.upec_save_practice_progress(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.upec_save_practice_progress(uuid, uuid, text, text, integer) to service_role;


-- Publish an external paper and its assessment together, after validation.
create or replace function public.upec_publish_external_cbt_paper(
  p_assessment uuid,
  p_staff uuid
) returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_assessment public.upec_assessments%rowtype;
  v_paper public.upec_cbt_exam_papers%rowtype;
begin
  select * into v_assessment from public.upec_assessments
  where id=p_assessment for update;
  if not found then raise exception 'Assessment not found'; end if;
  if v_assessment.status <> 'draft' or v_assessment.question_source <> 'external_provider' then
    raise exception 'Only an external-provider draft can be published';
  end if;
  select * into v_paper from public.upec_cbt_exam_papers
  where assessment_id=p_assessment and status in ('draft','validated')
  order by version desc limit 1 for update;
  if not found or v_paper.status <> 'validated' or v_paper.question_count < 1 then
    raise exception 'The external question paper has not passed validation';
  end if;
  update public.upec_cbt_exam_papers
    set status='published', published_at=now()
    where id=v_paper.id;
  update public.upec_assessments
    set status='published'
    where id=p_assessment and status='draft';
  return v_paper.id;
end;
$$;

-- External paper submissions are scored only against the immutable published snapshot.
create or replace function public.upec_submit_external_cbt_assessment(
  p_attempt uuid,
  p_student uuid,
  p_answers jsonb
) returns table(attempt_id uuid, correct_count integer, question_count integer, submitted_time timestamptz)
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.upec_assessment_attempts%rowtype;
  v_paper public.upec_cbt_exam_papers%rowtype;
  v_total integer;
  v_correct integer;
begin
  select * into v_attempt from public.upec_assessment_attempts
    where id=p_attempt and student_account_id=p_student for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.submitted_at is not null then
    return query select v_attempt.id,v_attempt.score,v_attempt.total_questions,v_attempt.submitted_at;
    return;
  end if;
  if now()>v_attempt.expires_at+interval '30 seconds' then
    raise exception 'Examination submission deadline passed' using errcode='22023';
  end if;
  if v_attempt.paper_id is null then raise exception 'External examination paper is missing'; end if;
  select * into v_paper from public.upec_cbt_exam_papers
    where id=v_attempt.paper_id and status='published';
  if not found then raise exception 'Published examination paper is unavailable'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>100000 then
    raise exception 'Invalid answer payload' using errcode='22023';
  end if;
  if exists(
    select 1 from jsonb_each_text(p_answers) answer
    where answer.value not in ('A','B','C','D')
      or not exists(
        select 1 from jsonb_array_elements(v_paper.question_snapshot) q
        where q->>'id'=answer.key
      )
  ) then raise exception 'Invalid answer selection' using errcode='22023'; end if;

  select count(*),count(*) filter(where p_answers->>(q->>'id')=q->>'correctAnswer')
    into v_total,v_correct
    from jsonb_array_elements(v_paper.question_snapshot) q;

  update public.upec_assessment_attempts
    set answers=p_answers,score=v_correct,total_questions=v_total,submitted_at=now()
    where id=p_attempt returning * into v_attempt;
  return query select v_attempt.id,v_attempt.score,v_attempt.total_questions,v_attempt.submitted_at;
end;
$$;

revoke all on function public.upec_publish_external_cbt_paper(uuid,uuid) from public,anon,authenticated;
revoke all on function public.upec_submit_external_cbt_assessment(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.upec_publish_external_cbt_paper(uuid,uuid) to service_role;
grant execute on function public.upec_submit_external_cbt_assessment(uuid,uuid,jsonb) to service_role;


create or replace function public.upec_begin_external_cbt_assessment(
  p_assessment uuid,
  p_student uuid
) returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_exam public.upec_assessments%rowtype;
  v_paper public.upec_cbt_exam_papers%rowtype;
  v_attempt uuid;
begin
  select * into v_exam from public.upec_assessments
    where id=p_assessment and status='published' and question_source='external_provider'
    for update;
  if not found then raise exception 'Assessment unavailable' using errcode='P0002'; end if;
  if v_exam.opens_at is not null and now()<v_exam.opens_at then
    raise exception 'Assessment has not opened' using errcode='P0002';
  end if;
  if v_exam.closes_at is not null and now()>=v_exam.closes_at then
    raise exception 'Assessment is closed' using errcode='P0002';
  end if;
  if v_exam.restricted and not exists(
    select 1 from public.upec_assessment_eligibility
    where assessment_id=p_assessment and student_account_id=p_student
  ) then raise exception 'Candidate is not eligible' using errcode='42501'; end if;
  select * into v_paper from public.upec_cbt_exam_papers
    where assessment_id=p_assessment and status='published'
    order by version desc limit 1;
  if not found then raise exception 'Published question paper unavailable' using errcode='P0002'; end if;

  insert into public.upec_assessment_attempts(
    assessment_id,student_account_id,expires_at,paper_id
  ) values (
    p_assessment,p_student,
    least(now()+make_interval(mins=>v_exam.duration_minutes),
      coalesce(v_exam.closes_at,now()+make_interval(mins=>v_exam.duration_minutes))),
    v_paper.id
  ) on conflict(assessment_id,student_account_id) do nothing
    returning id into v_attempt;

  if v_attempt is null then
    select id into v_attempt from public.upec_assessment_attempts
      where assessment_id=p_assessment and student_account_id=p_student;
    if not exists(select 1 from public.upec_assessment_attempts where id=v_attempt and paper_id=v_paper.id) then
      raise exception 'This candidate already has an attempt on another paper version';
    end if;
  end if;
  return v_attempt;
end;
$$;

revoke all on function public.upec_begin_external_cbt_assessment(uuid,uuid) from public,anon,authenticated;
grant execute on function public.upec_begin_external_cbt_assessment(uuid,uuid) to service_role;


-- Preserve the answers already autosaved by the candidate when an attempt expires.
-- Score external papers from their immutable snapshot and institutional papers from
-- the approved question links; never replace saved answers with an empty object.
create or replace function public.upec_finalize_expired_attempts(p_student uuid)
returns integer
language plpgsql security definer
set search_path=public,pg_temp
as $$
declare
  attempt_row public.upec_assessment_attempts%rowtype;
  total integer;
  correct integer;
  affected integer := 0;
begin
  for attempt_row in
    select * from public.upec_assessment_attempts
    where student_account_id=p_student
      and submitted_at is null
      and expires_at < now() - interval '30 seconds'
    for update
  loop
    if attempt_row.paper_id is not null then
      select count(*),count(*) filter(
        where attempt_row.answers->>(q->>'id')=q->>'correctAnswer'
      ) into total,correct
      from public.upec_cbt_exam_papers paper,
           jsonb_array_elements(paper.question_snapshot) q
      where paper.id=attempt_row.paper_id;
    else
      select count(*),count(*) filter(
        where attempt_row.answers->>q.id::text=q.correct_option
      ) into total,correct
      from public.upec_assessment_questions link
      join public.upec_teacher_questions q on q.id=link.question_id
      where link.assessment_id=attempt_row.assessment_id;
    end if;
    update public.upec_assessment_attempts
      set submitted_at=expires_at,
          score=coalesce(correct,0),
          total_questions=coalesce(total,0),
          last_saved_at=now()
      where id=attempt_row.id and submitted_at is null;
    affected:=affected+1;
  end loop;
  return affected;
end;
$$;
revoke all on function public.upec_finalize_expired_attempts(uuid) from public,anon,authenticated;
grant execute on function public.upec_finalize_expired_attempts(uuid) to service_role;

-- Server-side autosave for external scheduled papers. The row lock serialises
-- simultaneous devices and records the latest subject/question progress.
create or replace function public.upec_save_external_cbt_progress(
  p_attempt uuid,
  p_student uuid,
  p_answers jsonb,
  p_current_question_index integer,
  p_subject_progress jsonb default '{}'::jsonb
) returns timestamptz
language plpgsql security definer
set search_path=public,pg_temp
as $$
declare
  v_attempt public.upec_assessment_attempts%rowtype;
  v_paper public.upec_cbt_exam_papers%rowtype;
  v_now timestamptz:=now();
begin
  select * into v_attempt from public.upec_assessment_attempts
    where id=p_attempt and student_account_id=p_student for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.submitted_at is not null then raise exception 'Attempt already submitted' using errcode='22023'; end if;
  if v_now>v_attempt.expires_at then raise exception 'Examination time expired' using errcode='22023'; end if;
  if v_attempt.paper_id is null then raise exception 'External paper not attached' using errcode='22023'; end if;
  if p_current_question_index<0 or p_current_question_index>500 then raise exception 'Invalid question position' using errcode='22023'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or jsonb_typeof(p_subject_progress) is distinct from 'object'
     or octet_length(p_answers::text)>100000 then raise exception 'Invalid progress payload' using errcode='22023'; end if;
  select * into v_paper from public.upec_cbt_exam_papers
    where id=v_attempt.paper_id and status='published';
  if not found then raise exception 'Published paper unavailable' using errcode='P0002'; end if;
  if exists(
    select 1 from jsonb_each_text(p_answers) a
    where a.value not in ('A','B','C','D')
       or not exists(select 1 from jsonb_array_elements(v_paper.question_snapshot) q where q->>'id'=a.key)
  ) then raise exception 'Invalid saved answer' using errcode='22023'; end if;
  update public.upec_assessment_attempts
    set answers=p_answers,current_question_index=p_current_question_index,
        subject_progress=p_subject_progress,last_saved_at=v_now
    where id=p_attempt;
  insert into public.upec_cbt_attempt_events(attempt_id,event_type,event_data,occurred_at)
    values(p_attempt,'answer_saved',jsonb_build_object('answered',jsonb_object_length(p_answers),'currentQuestionIndex',p_current_question_index),v_now);
  return v_now;
end;
$$;
revoke all on function public.upec_save_external_cbt_progress(uuid,uuid,jsonb,integer,jsonb) from public,anon,authenticated;
grant execute on function public.upec_save_external_cbt_progress(uuid,uuid,jsonb,integer,jsonb) to service_role;
