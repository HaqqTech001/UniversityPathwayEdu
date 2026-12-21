-- Monotonic autosave revisions protect scheduled exam answers from delayed requests.
alter table public.upec_assessment_attempts
  add column if not exists save_revision bigint not null default 0;

create or replace function public.upec_save_cbt_attempt_progress(
  p_attempt uuid,
  p_student uuid,
  p_answers jsonb,
  p_current_question_index integer,
  p_subject_progress jsonb default '{}'::jsonb,
  p_save_revision bigint default 0
) returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_attempt public.upec_assessment_attempts%rowtype;
  v_paper public.upec_cbt_exam_papers%rowtype;
  v_now timestamptz:=clock_timestamp();
  v_revision bigint;
begin
  if p_save_revision<0 or p_current_question_index<0 or p_current_question_index>500 then
    raise exception 'Invalid progress revision or question position' using errcode='22023';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object'
     or jsonb_typeof(p_subject_progress) is distinct from 'object'
     or octet_length(p_answers::text)>100000 then
    raise exception 'Invalid answer progress payload' using errcode='22023';
  end if;

  select * into v_attempt
  from public.upec_assessment_attempts
  where id=p_attempt and student_account_id=p_student
  for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.submitted_at is not null then raise exception 'Attempt already submitted' using errcode='22023'; end if;
  if v_now>v_attempt.expires_at then raise exception 'Examination time expired' using errcode='22023'; end if;

  if p_save_revision<=coalesce(v_attempt.save_revision,0) then
    return jsonb_build_object('saved',false,'stale',true,'saveRevision',coalesce(v_attempt.save_revision,0),'savedAt',v_attempt.last_saved_at);
  end if;

  if v_attempt.paper_id is not null then
    select * into v_paper from public.upec_cbt_exam_papers
    where id=v_attempt.paper_id and status='published';
    if not found then raise exception 'Published paper unavailable' using errcode='P0002'; end if;
    if exists(
      select 1 from jsonb_each_text(p_answers) a
      where a.value not in ('A','B','C','D')
        or not exists(select 1 from jsonb_array_elements(v_paper.question_snapshot) q where q->>'id'=a.key)
    ) then raise exception 'Invalid saved answer' using errcode='22023'; end if;
  else
    if exists(select 1 from jsonb_each_text(p_answers) a where a.value not in ('A','B','C','D')) then
      raise exception 'Invalid saved answer' using errcode='22023';
    end if;
    if exists(
      select 1 from jsonb_each_text(p_answers) a
      where not exists(
        select 1 from public.upec_assessment_questions aq
        where aq.assessment_id=v_attempt.assessment_id and aq.question_id::text=a.key
      )
    ) then raise exception 'Answer does not belong to this examination' using errcode='22023'; end if;
  end if;

  v_revision:=p_save_revision;
  update public.upec_assessment_attempts
  set answers=p_answers,
      current_question_index=p_current_question_index,
      subject_progress=p_subject_progress,
      save_revision=v_revision,
      last_saved_at=v_now
  where id=p_attempt;

  insert into public.upec_cbt_attempt_events(attempt_id,event_type,event_data,occurred_at)
  values(p_attempt,'answer_saved',jsonb_build_object(
    'answered',jsonb_object_length(p_answers),
    'currentQuestionIndex',p_current_question_index,
    'saveRevision',v_revision
  ),v_now);

  return jsonb_build_object('saved',true,'stale',false,'saveRevision',v_revision,'savedAt',v_now);
end;
$$;

revoke all on function public.upec_save_cbt_attempt_progress(uuid,uuid,jsonb,integer,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.upec_save_cbt_attempt_progress(uuid,uuid,jsonb,integer,jsonb,bigint) to service_role;
