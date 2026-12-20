-- Bounded, server-authoritative interruption recovery for scheduled CBT attempts.
-- Recovery is calculated from missed server heartbeats and can never exceed the
-- grace budget configured on the assessment. It does not change personal practice.
alter table public.upec_assessment_attempts
  add column if not exists last_heartbeat_at timestamptz;

create or replace function public.upec_record_cbt_heartbeat(
  p_attempt uuid,
  p_student uuid,
  p_current_question_index integer default null,
  p_event text default 'heartbeat'
) returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_attempt public.upec_assessment_attempts%rowtype;
  v_assessment public.upec_assessments%rowtype;
  v_telemetry public.upec_assessment_telemetry%rowtype;
  v_now timestamptz:=clock_timestamp();
  v_gap integer:=0;
  v_remaining integer:=0;
  v_grant integer:=0;
  v_new_expiry timestamptz;
begin
  if p_event not in ('heartbeat','tab-focus-lost','connection_restored') then
    raise exception 'Unsupported heartbeat event' using errcode='22023';
  end if;
  if p_current_question_index is not null and p_current_question_index not between 0 and 500 then
    raise exception 'Invalid question position' using errcode='22023';
  end if;

  select * into v_attempt
  from public.upec_assessment_attempts
  where id=p_attempt and student_account_id=p_student
  for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.submitted_at is not null then
    raise exception 'Attempt already submitted' using errcode='22023';
  end if;

  select * into v_assessment
  from public.upec_assessments
  where id=v_attempt.assessment_id;
  if not found then raise exception 'Assessment not found' using errcode='P0002'; end if;

  select * into v_telemetry
  from public.upec_assessment_telemetry
  where attempt_id=p_attempt
  for update;

  if p_event='connection_restored' and v_attempt.last_heartbeat_at is not null then
    v_gap:=case when extract(epoch from (v_now-v_attempt.last_heartbeat_at))>30 then floor(extract(epoch from (v_now-v_attempt.last_heartbeat_at)))::integer else 0 end;
    v_remaining:=greatest(0,v_assessment.interruption_grace_seconds-coalesce(v_attempt.accumulated_grace_seconds,0));
    v_grant:=least(v_gap,v_remaining);
  end if;

  -- Do not revive an attempt after its original deadline plus its remaining
  -- configured recovery budget. This also prevents repeated reconnects extending
  -- an examination indefinitely.
  if v_now>v_attempt.expires_at+make_interval(secs=>v_remaining) then
    raise exception 'Examination deadline and recovery allowance have expired' using errcode='22023';
  end if;

  v_new_expiry:=v_attempt.expires_at+make_interval(secs=>v_grant);

  update public.upec_assessment_attempts
  set expires_at=v_new_expiry,
      accumulated_grace_seconds=coalesce(accumulated_grace_seconds,0)+v_grant,
      last_heartbeat_at=v_now,
      current_question_index=coalesce(p_current_question_index,current_question_index),
      last_saved_at=v_now
  where id=p_attempt;

  if v_telemetry.id is null then
    insert into public.upec_assessment_telemetry(
      attempt_id,last_heartbeat_at,tab_focus_lost_count,current_question_index
    ) values (
      p_attempt,v_now,case when p_event='tab-focus-lost' then 1 else 0 end,
      coalesce(p_current_question_index,0)
    );
  else
    update public.upec_assessment_telemetry
    set last_heartbeat_at=v_now,
        tab_focus_lost_count=tab_focus_lost_count+case when p_event='tab-focus-lost' then 1 else 0 end,
        current_question_index=coalesce(p_current_question_index,current_question_index)
    where id=v_telemetry.id;
  end if;

  insert into public.upec_cbt_attempt_events(attempt_id,event_type,event_data,occurred_at)
  values(
    p_attempt,
    case p_event when 'tab-focus-lost' then 'tab_focus_lost' when 'connection_restored' then 'connection_restored' else 'heartbeat' end,
    jsonb_build_object('event',p_event,'gapSeconds',v_gap),
    v_now
  );

  if v_grant>0 then
    insert into public.upec_cbt_attempt_events(attempt_id,event_type,event_data,occurred_at)
    values(p_attempt,'grace_applied',jsonb_build_object(
      'seconds',v_grant,'totalSeconds',coalesce(v_attempt.accumulated_grace_seconds,0)+v_grant,
      'configuredLimitSeconds',v_assessment.interruption_grace_seconds
    ),v_now);
  end if;

  return jsonb_build_object(
    'recordedAt',v_now,
    'graceAppliedSeconds',v_grant,
    'expiresAt',v_new_expiry
  );
end;
$$;

revoke all on function public.upec_record_cbt_heartbeat(uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.upec_record_cbt_heartbeat(uuid,uuid,integer,text) to service_role;
