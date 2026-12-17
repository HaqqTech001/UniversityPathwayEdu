-- University Pathway programme hierarchy and approved 2026 fee structure.
-- Additive and history-preserving: existing invoices and payment records are untouched.

alter table public.upec_academic_programmes
  add column if not exists parent_code text references public.upec_academic_programmes(code) on update cascade on delete restrict;

insert into public.upec_academic_programmes(code,name,description,active,parent_code)
values ('ALEVEL','A-Level Programmes','Advanced-level preparation pathway containing IJMB and JUPEB.',true,null)
on conflict (code) do update set name=excluded.name,description=excluded.description,active=true;

update public.upec_academic_programmes
set name='IJMB',description='Interim Joint Matriculation Board advanced-level programme.',parent_code='ALEVEL',active=true
where code='IJMB';

insert into public.upec_academic_programmes(code,name,description,active,parent_code)
values ('JUPEB','JUPEB','Joint Universities Preliminary Examinations Board advanced-level programme.','true','ALEVEL')
on conflict (code) do update set name=excluded.name,description=excluded.description,parent_code='ALEVEL',active=true;

update public.upec_academic_programmes
set name='SSCE Coaching (WAEC, NECO & NABTEB)',
    description='Senior Secondary Certificate Examination coaching across Science, Arts and Social Science tracks.',
    active=true
where code='OLEVEL';

update public.upec_academic_programmes
set name='UTME Coaching (JAMB)',
    description='Unified Tertiary Matriculation Examination coaching.',
    active=true
where code='JAMB';

-- A fee rate is scoped by delivery mode and academic track. Legacy rows remain
-- available as the all/all combination and are not rewritten or deleted.
alter table public.upec_programme_fee_rates
  add column if not exists delivery_mode text not null default 'all',
  add column if not exists study_track text not null default 'all';

alter table public.upec_programme_fee_rates
  drop constraint if exists upec_programme_fee_rates_delivery_mode_check,
  add constraint upec_programme_fee_rates_delivery_mode_check
    check (delivery_mode in ('all','full_time','after_school')),
  drop constraint if exists upec_programme_fee_rates_study_track_check,
  add constraint upec_programme_fee_rates_study_track_check
    check (study_track in ('all','science','arts','social_science'));

alter table public.upec_programme_fee_rates
  drop constraint if exists upec_programme_fee_rates_programme_code_effective_month_key;
create unique index if not exists upec_programme_fee_rates_scope_effective_uidx
  on public.upec_programme_fee_rates(programme_code,delivery_mode,study_track,effective_month);

-- Store the delivery and track selected on each invoice. Existing invoices
-- keep their values via the all/all defaults and all historic amounts remain unchanged.
alter table public.upec_student_monthly_fees
  add column if not exists delivery_mode text not null default 'all',
  add column if not exists study_track text not null default 'all';

alter table public.upec_student_monthly_fees
  drop constraint if exists upec_student_monthly_fees_delivery_mode_check,
  add constraint upec_student_monthly_fees_delivery_mode_check
    check (delivery_mode in ('all','full_time','after_school')),
  drop constraint if exists upec_student_monthly_fees_study_track_check,
  add constraint upec_student_monthly_fees_study_track_check
    check (study_track in ('all','science','arts','social_science'));

alter table public.upec_student_monthly_fees
  drop constraint if exists upec_student_monthly_fees_student_account_id_programme_code_key;
create unique index if not exists upec_student_monthly_fees_scope_month_uidx
  on public.upec_student_monthly_fees(student_account_id,programme_code,delivery_mode,study_track,billing_month);

-- The application fee is a single application charge, separate from tuition.
-- Registration rate history is effective-dated and the fee is not duplicated per programme.
with actor as (
  select account_id from public.local_staff_members
  where active=true and role in ('super_admin','admin')
  order by case when role='super_admin' then 0 else 1 end
  limit 1
)
insert into public.upec_registration_fee_rates(programme_code,amount_ngn,effective_month,created_by)
select 'APPLICATION',10000,date '2026-12-01',actor.account_id from actor
on conflict (programme_code,effective_month) do nothing;

-- Approved monthly coaching rates supplied by management.
with actor as (
  select account_id from public.local_staff_members
  where active=true and role in ('super_admin','admin')
  order by case when role='super_admin' then 0 else 1 end
  limit 1
),
rates(programme_code,delivery_mode,study_track,monthly_amount_ngn) as (
  values
    ('OLEVEL','full_time','science',55000::numeric),
    ('OLEVEL','full_time','arts',55000::numeric),
    ('OLEVEL','full_time','social_science',55000::numeric),
    ('OLEVEL','after_school','all',35000::numeric),
    ('JAMB','full_time','all',55000::numeric),
    ('JAMB','after_school','all',35000::numeric)
)
insert into public.upec_programme_fee_rates(programme_code,delivery_mode,study_track,monthly_amount_ngn,effective_month,created_by)
select rates.programme_code,rates.delivery_mode,rates.study_track,rates.monthly_amount_ngn,date '2026-12-01',actor.account_id
from rates cross join actor
on conflict (programme_code,delivery_mode,study_track,effective_month) do nothing;

-- Private tutoring uses the existing service-request/payment workflow.
alter table public.upec_service_catalogue
  drop constraint if exists upec_service_catalogue_code_check,
  add constraint upec_service_catalogue_code_check
    check (code in ('extramural_lessons','educational_consultation','home_lesson','private_lesson_pathway'));

insert into public.upec_service_catalogue(code,name,description,active,allow_online,allow_physical,fee_ngn,offerings)
values
 ('home_lesson','Home Lesson','Private one-to-one tutoring delivered at the student home.',true,false,true,100000,'[]'::jsonb),
 ('private_lesson_pathway','Private Lesson at Pathway','Private one-to-one tutoring delivered at the Pathway centre.',true,false,true,85000,'[]'::jsonb)
on conflict (code) do update set
 name=excluded.name,description=excluded.description,active=true,
 allow_online=false,allow_physical=true,fee_ngn=excluded.fee_ngn,updated_at=now();

with actor as (
  select account_id from public.local_staff_members
  where active=true and role in ('super_admin','admin')
  order by case when role='super_admin' then 0 else 1 end
  limit 1
)
insert into public.upec_service_fee_rates(service_code,delivery_mode,amount_ngn,effective_from,created_by)
select v.service_code,'physical',v.amount_ngn,date '2026-12-01',actor.account_id
from (values ('home_lesson',100000::numeric),('private_lesson_pathway',85000::numeric)) v(service_code,amount_ngn)
cross join actor
on conflict (service_code,delivery_mode,effective_from) do nothing;
