-- Complete the UPEC application, Extramural and external-examination workflows.
-- Safe to re-run: additive columns, named constraints and private buckets only.

-- The live programme catalogue has a nullable code and no unique constraint.
-- Enforce uniqueness only for named programme codes; preserve any legacy null rows.
create unique index if not exists upec_academic_programmes_code_uidx
 on public.upec_academic_programmes(code) where code is not null;

insert into public.upec_academic_programmes(code,name,description,active)
select v.code,v.name,v.description,true
from (values
 ('IJMB','IJMB Programme','Interim Joint Matriculation Board examination preparation.'),
 ('OLEVEL','O''Level Preparation','Preparation for approved O''Level examinations.'),
 ('JAMB','JAMB (UTME) Coaching','Unified Tertiary Matriculation Examination coaching.')
) as v(code,name,description)
where not exists (
 select 1 from public.upec_academic_programmes p where p.code=v.code
);

-- Extramural Lessons is the only confirmed additional service offering.
-- Preserve historic consultation records, but do not advertise it as a separate active service.
update public.upec_service_catalogue set active=false,updated_at=now() where code='educational_consultation';

-- Extramural requests are not confirmed bookings until quoted, paid and scheduled.
alter table public.upec_service_catalogue
 add column if not exists offerings jsonb not null default '[]'::jsonb;

alter table public.upec_service_requests
 add column if not exists fee_amount_ngn numeric(12,2),
 add column if not exists payment_status text not null default 'quote_pending',
 add column if not exists payment_reference text,
 add column if not exists payment_evidence_path text,
 add column if not exists payment_evidence_mime_type text,
 add column if not exists payment_evidence_size_bytes integer,
 add column if not exists payment_evidence_uploaded_at timestamptz,
 add column if not exists payment_verified_by uuid references public.local_accounts(id),
 add column if not exists payment_verified_at timestamptz,
 add column if not exists payment_review_note text,
 add column if not exists payment_reviewed_by uuid references public.local_accounts(id),
 add column if not exists payment_reviewed_at timestamptz;

alter table public.upec_service_requests
 drop constraint if exists upec_service_requests_payment_status_check;
alter table public.upec_service_requests
 add constraint upec_service_requests_payment_status_check
 check(payment_status in ('quote_pending','awaiting_payment','evidence_submitted','verified','rejected'));

alter table public.upec_service_requests
 drop constraint if exists upec_service_requests_payment_amount_check;
alter table public.upec_service_requests
 add constraint upec_service_requests_payment_amount_check
 check(fee_amount_ngn is null or fee_amount_ngn>=0);

create table if not exists public.upec_service_request_payment_audit (
 id uuid primary key default gen_random_uuid(),
 service_request_id uuid not null references public.upec_service_requests(id) on delete restrict,
 actor_id uuid not null references public.local_accounts(id),
 action text not null check(action in ('quoted','evidence_submitted','verified','rejected','scheduled','rescheduled','declined')),
 amount_ngn numeric(12,2),
 note text,
 created_at timestamptz not null default now()
);
create index if not exists upec_service_payment_audit_lookup
 on public.upec_service_request_payment_audit(service_request_id,created_at desc);
alter table public.upec_service_request_payment_audit enable row level security;
revoke all on public.upec_service_request_payment_audit from anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('upec-service-payment','upec-service-payment',false,5242880,array['application/pdf','image/png','image/jpeg']),
 ('upec-exam-registration-evidence','upec-exam-registration-evidence',false,5242880,array['application/pdf','image/png','image/jpeg'])
on conflict(id) do nothing;

-- Record finance decisions on the existing application-payment evidence table.
alter table public.upec_application_payment_evidence
 add column if not exists reviewed_by uuid references public.local_accounts(id),
 add column if not exists reviewed_at timestamptz,
 add column if not exists rejection_reason text;

-- Application approval is forbidden until the linked receipt has been approved.
create or replace function public.upec_review_application(
 p_application_id uuid,p_reviewer_id uuid,p_status text,p_note text default null
) returns table(id uuid,reference_number text,status text)
language plpgsql security definer set search_path=public
as $function$
declare v_old text;v_role text;v_permissions text[];v_ref text;v_account uuid;v_receipt_status text;
begin
 select role,permissions into v_role,v_permissions
 from public.local_staff_members where account_id=p_reviewer_id and active=true;
 if not found or not (v_role in ('super_admin','admin','admissions_officer') or 'applications.review'=any(coalesce(v_permissions,'{}'::text[]))) then
  raise exception 'Reviewer not authorized' using errcode='42501';
 end if;
 if p_status not in ('under_review','approved','action_required','rejected') then raise exception 'Invalid status'; end if;
 if p_status in ('rejected','action_required') and length(trim(coalesce(p_note,'')))<5 then raise exception 'Review reason required'; end if;
 select a.status,a.reference_number,a.account_id into v_old,v_ref,v_account
 from public.local_student_applications a where a.id=p_application_id for update;
 if not found then raise exception 'Application not found'; end if;
 if not ((v_old='submitted' and p_status='under_review') or (v_old='under_review' and p_status in ('approved','action_required','rejected')) or (v_old='action_required' and p_status='under_review')) then
  raise exception 'Invalid status transition';
 end if;
 if p_status='approved' then
  select e.review_status into v_receipt_status
  from public.upec_application_payment_evidence e
  where e.application_id=p_application_id and e.student_account_id=v_account
  order by e.created_at desc limit 1 for update;
  -- Finance's existing application-receipt endpoint stores the DB state as 'approved'.
  if v_receipt_status is distinct from 'approved' then
   raise exception 'Application payment receipt must be approved by Finance before admission approval' using errcode='23514';
  end if;
 end if;
 update public.local_student_applications a set status=p_status where a.id=p_application_id;
 insert into public.local_application_reviews(application_id,reviewer_account_id,previous_status,new_status,note)
 values(p_application_id,p_reviewer_id,v_old,p_status,nullif(trim(coalesce(p_note,'')),''));
 return query select p_application_id,v_ref,p_status;
end $function$;
revoke all on function public.upec_review_application(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.upec_review_application(uuid,uuid,text,text) to service_role;

-- External exam evidence is private and must be present before a record is verified.
alter table public.upec_exam_registrations
 add column if not exists evidence_storage_path text,
 add column if not exists evidence_mime_type text,
 add column if not exists evidence_size_bytes integer,
 add column if not exists verification_source text,
 add column if not exists verification_note text;

alter table public.upec_exam_registration_audit
 add column if not exists verification_source text,
 add column if not exists verification_note text;

create or replace function public.upec_audit_exam_verification()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $function$
begin
 if new.status='verified' and old.status is distinct from 'verified' then
  if new.evidence_storage_path is null or new.verification_source is null or new.verification_note is null then
   raise exception 'Official evidence and verification source are required' using errcode='23514';
  end if;
  insert into public.upec_exam_registration_audit(registration_id,actor_id,action,verification_source,verification_note)
  values(new.id,new.verified_by,'verified',new.verification_source,new.verification_note);
 end if;
 return new;
end
$function$;

drop trigger if exists upec_exam_verified_audit_trigger on public.upec_exam_registrations;
create trigger upec_exam_verified_audit_trigger
 before update of status on public.upec_exam_registrations
 for each row execute function public.upec_audit_exam_verification();

revoke all on function public.upec_audit_exam_verification() from public,anon,authenticated;
grant execute on function public.upec_audit_exam_verification() to service_role;

alter table public.upec_exam_registration_audit enable row level security;
revoke all on public.upec_exam_registration_audit from anon,authenticated;
