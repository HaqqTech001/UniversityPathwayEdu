-- Prevent a stale second device or delayed submit request from overwriting newer autosaved answers.
-- These overloads require the exact latest autosave revision while holding the attempt row lock.

create or replace function public.upec_submit_assessment(
  p_attempt uuid,
  p_student uuid,
  p_answers jsonb,
  p_save_revision bigint,
  p_use_saved_answers boolean default false
) returns table(attempt_id uuid,correct_count integer,question_count integer,submitted_time timestamptz)
language plpgsql security definer
set search_path=public,pg_temp
as $$
declare
  v_attempt public.upec_assessment_attempts%rowtype;
  v_total integer;
  v_correct integer;
begin
  select * into v_attempt
  from public.upec_assessment_attempts
  where id=p_attempt and student_account_id=p_student
  for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.submitted_at is not null then
    return query select v_attempt.id,v_attempt.score,v_attempt.total_questions,v_attempt.submitted_at;
    return;
  end if;
  if p_save_revision is null or p_save_revision<>coalesce(v_attempt.save_revision,0) then
    raise exception 'Answers changed on another session. Reload the latest saved answers before submitting.' using errcode='40001';
  end if;
  if coalesce(p_use_saved_answers,false) then
    p_answers:=coalesce(v_attempt.answers,'{}'::jsonb);
  end if;
  if now()>v_attempt.expires_at+interval '30 seconds' then
    raise exception 'Examination submission deadline passed' using errcode='22023';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>100000 then
    raise exception 'Invalid answer payload' using errcode='22023';
  end if;
  if exists(
    select 1 from jsonb_each_text(p_answers) a
    where a.value not in ('A','B','C','D')
       or not exists(
         select 1 from public.upec_assessment_questions aq
         where aq.assessment_id=v_attempt.assessment_id and aq.question_id::text=a.key
       )
  ) then raise exception 'Invalid answer selection' using errcode='22023'; end if;

  select count(*),count(*) filter(where p_answers->>q.id::text=q.correct_option)
  into v_total,v_correct
  from public.upec_assessment_questions aq
  join public.upec_teacher_questions q on q.id=aq.question_id
  where aq.assessment_id=v_attempt.assessment_id;

  update public.upec_assessment_attempts
  set answers=p_answers,score=v_correct,total_questions=v_total,submitted_at=now()
  where id=p_attempt returning * into v_attempt;
  return query select v_attempt.id,v_attempt.score,v_attempt.total_questions,v_attempt.submitted_at;
end;
$$;

create or replace function public.upec_submit_external_cbt_assessment(
  p_attempt uuid,
  p_student uuid,
  p_answers jsonb,
  p_save_revision bigint,
  p_use_saved_answers boolean default false
) returns table(attempt_id uuid,correct_count integer,question_count integer,submitted_time timestamptz)
language plpgsql security definer
set search_path=public,pg_temp
as $$
declare
  v_attempt public.upec_assessment_attempts%rowtype;
  v_paper public.upec_cbt_exam_papers%rowtype;
  v_total integer;
  v_correct integer;
begin
  select * into v_attempt
  from public.upec_assessment_attempts
  where id=p_attempt and student_account_id=p_student
  for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.submitted_at is not null then
    return query select v_attempt.id,v_attempt.score,v_attempt.total_questions,v_attempt.submitted_at;
    return;
  end if;
  if p_save_revision is null or p_save_revision<>coalesce(v_attempt.save_revision,0) then
    raise exception 'Answers changed on another session. Reload the latest saved answers before submitting.' using errcode='40001';
  end if;
  if coalesce(p_use_saved_answers,false) then
    p_answers:=coalesce(v_attempt.answers,'{}'::jsonb);
  end if;
  if now()>v_attempt.expires_at+interval '30 seconds' then
    raise exception 'Examination submission deadline passed' using errcode='22023';
  end if;
  if v_attempt.paper_id is null then raise exception 'External examination paper is missing' using errcode='22023'; end if;
  select * into v_paper from public.upec_cbt_exam_papers
  where id=v_attempt.paper_id and status='published';
  if not found then raise exception 'Published examination paper is unavailable' using errcode='P0002'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>100000 then
    raise exception 'Invalid answer payload' using errcode='22023';
  end if;
  if exists(
    select 1 from jsonb_each_text(p_answers) a
    where a.value not in ('A','B','C','D')
       or not exists(select 1 from jsonb_array_elements(v_paper.question_snapshot) q where q->>'id'=a.key)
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

revoke all on function public.upec_submit_assessment(uuid,uuid,jsonb,bigint,boolean) from public,anon,authenticated;
revoke all on function public.upec_submit_external_cbt_assessment(uuid,uuid,jsonb,bigint,boolean) from public,anon,authenticated;
grant execute on function public.upec_submit_assessment(uuid,uuid,jsonb,bigint,boolean) to service_role;
grant execute on function public.upec_submit_external_cbt_assessment(uuid,uuid,jsonb,bigint,boolean) to service_role;
