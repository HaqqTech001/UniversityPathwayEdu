-- Complete the Finance review contract and make application/evidence linking atomic.
alter table public.upec_application_payment_evidence
 add column if not exists reviewed_by uuid references public.local_accounts(id),
 add column if not exists reviewed_at timestamptz,
 add column if not exists rejection_reason text;

-- Serialize receipt creation per student without deleting or rewriting any
-- pre-existing Finance evidence. The account-row lock closes concurrent upload races.
create or replace function public.upec_guard_pending_application_receipt()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
 if new.application_id is null and new.review_status='pending' then
  perform 1 from public.local_accounts where id=new.student_account_id for update;
  if exists(
   select 1 from public.upec_application_payment_evidence e
   where e.student_account_id=new.student_account_id
     and e.application_id is null and e.review_status='pending'
  ) then
   raise exception 'A pending application payment receipt already exists for this student'
    using errcode='23505';
  end if;
 end if;
 return new;
end
$$;
drop trigger if exists upec_application_payment_pending_guard on public.upec_application_payment_evidence;
create trigger upec_application_payment_pending_guard
 before insert on public.upec_application_payment_evidence
 for each row execute function public.upec_guard_pending_application_receipt();

create or replace function public.upec_submit_application_with_payment(
 p_student_id uuid,
 p_evidence_id uuid,
 p_programme text,
 p_academic_session text,
 p_subjects text[],
 p_form_data jsonb
) returns setof public.local_student_applications
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 v_evidence public.upec_application_payment_evidence%rowtype;
 v_application public.local_student_applications%rowtype;
 v_linked integer;
begin
 if p_student_id is null or p_evidence_id is null
    or nullif(trim(p_programme),'') is null
    or nullif(trim(p_academic_session),'') is null
    or p_form_data is null or jsonb_typeof(p_form_data)<>'object' then
  raise exception 'Invalid application submission' using errcode='22023';
 end if;

 select * into v_evidence
 from public.upec_application_payment_evidence
 where id=p_evidence_id and student_account_id=p_student_id
 for update;

 if not found or v_evidence.application_id is not null
    or v_evidence.review_status<>'verified' then
  raise exception 'A verified, unused application payment receipt is required'
   using errcode='23514';
 end if;

 insert into public.local_student_applications(
  account_id,programme,academic_session,subjects,form_data
 ) values (
  p_student_id,trim(p_programme),trim(p_academic_session),
  coalesce(p_subjects,'{}'::text[]),p_form_data
 )
 returning * into v_application;

 update public.upec_application_payment_evidence
 set application_id=v_application.id
 where id=p_evidence_id
   and student_account_id=p_student_id
   and application_id is null
   and review_status='verified';
 get diagnostics v_linked = row_count;

 if v_linked<>1 then
  raise exception 'Payment receipt could not be linked to the application'
   using errcode='40001';
 end if;

 return next v_application;
end
$$;

revoke all on function public.upec_submit_application_with_payment(uuid,uuid,text,text,text[],jsonb)
 from public,anon,authenticated;
grant execute on function public.upec_submit_application_with_payment(uuid,uuid,text,text,text[],jsonb)
 to service_role;
