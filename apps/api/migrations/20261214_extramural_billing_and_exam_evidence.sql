-- Complete the Extramural Lessons payment and scheduling lifecycle.
-- A request is a booking enquiry until UPEC quotes it, Finance verifies payment,
-- and an authorised staff member confirms a schedule.

alter table public.upec_service_catalogue
 add column if not exists offerings jsonb not null default '[]'::jsonb;

-- Seed only the four UPEC programme categories. Subject lists and combinations
-- remain staff-configured; no examination subjects are fabricated here.
insert into public.upec_academic_programmes(code,name,description,active)
values
 ('IJMB','IJMB Programme','Interim Joint Matriculation Board examination preparation.',true),
 ('OLEVEL','O''Level Preparation','Preparation for approved O''Level examinations.',true),
 ('JAMB','JAMB (UTME) Coaching','Unified Tertiary Matriculation Examination coaching.',true)
on conflict(code) do update set name=excluded.name,description=excluded.description,active=true;
alter table public.upec_service_requests
 add column if not exists fee_amount_ngn numeric(12,2),
 add column if not exists payment_status text not null default 'quote_pending',
 add column if not exists payment_reference text,
 add column if not exists payment_evidence_path text,
 add column if not exists payment_evidence_mime_type text,
 add column if not exists payment_evidence_size_bytes integer,
 add column if not exists payment_evidence_uploaded_at timestamptz,
 add column if not exists payment_verified_by uuid references public.local_accounts(id),
 add column if not exists payment_verified_at timestamptz;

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
values('upec-service-payment','upec-service-payment',false,5242880,array['application/pdf','image/png','image/jpeg'])
on conflict(id) do nothing;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('upec-exam-registration-evidence','upec-exam-registration-evidence',false,5242880,array['application/pdf','image/png','image/jpeg'])
on conflict(id) do nothing;

-- External exam evidence is private and verified by staff, with source attribution.
alter table public.upec_exam_registrations
 add column if not exists evidence_storage_path text,
 add column if not exists evidence_mime_type text,
 add column if not exists evidence_size_bytes integer,
 add column if not exists verification_source text,
 add column if not exists verification_note text;

alter table public.upec_exam_registration_audit
 drop constraint if exists upec_exam_registration_audit_action_check;
alter table public.upec_exam_registration_audit
 add constraint upec_exam_registration_audit_action_check
 check(action in ('verified'));

