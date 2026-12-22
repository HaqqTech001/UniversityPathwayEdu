-- Unified application-fee payment recording.
-- Finance enters the amount actually received; partial payments remain outstanding.
create sequence if not exists public.upec_payment_receipt_number_seq;

create table if not exists public.upec_application_fee_payments (
 id uuid primary key default gen_random_uuid(),
 student_account_id uuid not null references public.local_accounts(id),
 evidence_id uuid not null references public.upec_application_payment_evidence(id),
 amount_ngn numeric(12,2) not null check (amount_ngn > 0),
 reference text not null,
 receipt_number text not null unique,
 recorded_by uuid not null references public.local_accounts(id),
 recorded_at timestamptz not null default now(),
 constraint upec_application_fee_payments_evidence_unique unique(evidence_id),
 constraint upec_application_fee_payments_reference_nonempty check (length(trim(reference)) between 3 and 120)
);

create index if not exists upec_application_fee_payments_student_date_idx
 on public.upec_application_fee_payments(student_account_id, recorded_at desc);

alter table public.upec_application_payment_evidence
 add column if not exists amount_paid_ngn numeric(12,2),
 add column if not exists payment_reference text,
 add column if not exists payment_receipt_number text;

create or replace function public.upec_record_application_fee_payment(
 p_evidence_id uuid,
 p_amount numeric,
 p_reference text,
 p_staff uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 v_evidence public.upec_application_payment_evidence%rowtype;
 v_due numeric(12,2);
 v_paid_before numeric(12,2);
 v_paid_after numeric(12,2);
 v_receipt_number text;
 v_payment_id uuid;
 v_month date := date_trunc('month', now() at time zone 'Africa/Lagos')::date;
begin
 if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2) then
  raise exception 'Enter a valid positive amount received.';
 end if;
 if p_reference is null or length(trim(p_reference)) < 3 or length(trim(p_reference)) > 120 then
  raise exception 'Enter the bank transaction reference.';
 end if;

 select * into v_evidence
 from public.upec_application_payment_evidence
 where id = p_evidence_id
 for update;

 if not found then raise exception 'Application receipt not found.'; end if;
 if v_evidence.review_status not in ('pending','approved') then
  raise exception 'This receipt cannot be recorded again.';
 end if;
 if exists(select 1 from public.upec_application_fee_payments where evidence_id=p_evidence_id) then
  raise exception 'This receipt already has a recorded payment.';
 end if;

 select amount_ngn into v_due
 from public.upec_registration_fee_rates
 where programme_code='APPLICATION' and effective_month <= v_month
 order by effective_month desc limit 1;
 if v_due is null or v_due <= 0 then
  raise exception 'No valid application fee is configured for this month.';
 end if;

 select coalesce(sum(amount_ngn),0) into v_paid_before
 from public.upec_application_fee_payments
 where student_account_id=v_evidence.student_account_id;

 if v_paid_before + p_amount > v_due then
  raise exception 'Amount received exceeds the remaining application fee balance.';
 end if;
 v_paid_after := v_paid_before + p_amount;
 v_receipt_number := 'UP-PAY-' || to_char(now() at time zone 'Africa/Lagos','YYYYMMDD') || '-' ||
   lpad(nextval('public.upec_payment_receipt_number_seq')::text,6,'0');

 insert into public.upec_application_fee_payments(
  student_account_id,evidence_id,amount_ngn,reference,receipt_number,recorded_by
 ) values (
  v_evidence.student_account_id,p_evidence_id,p_amount,trim(p_reference),v_receipt_number,p_staff
 ) returning id into v_payment_id;

 update public.upec_application_payment_evidence
 set review_status=case when v_paid_after >= v_due then 'verified' else 'approved' end,
     reviewed_by=p_staff,reviewed_at=now(),rejection_reason=null,
     amount_paid_ngn=p_amount,payment_reference=trim(p_reference),payment_receipt_number=v_receipt_number
 where id=p_evidence_id;

 return jsonb_build_object(
  'paymentId',v_payment_id,
  'receiptNumber',v_receipt_number,
  'amountPaidNgn',p_amount,
  'amountDueNgn',v_due,
  'totalPaidNgn',v_paid_after,
  'balanceNgn',greatest(0,v_due-v_paid_after),
  'fullyPaid',v_paid_after >= v_due,
  'reviewStatus',case when v_paid_after >= v_due then 'verified' else 'approved' end
 );
end;
$$;

revoke all on function public.upec_record_application_fee_payment(uuid,numeric,text,uuid) from public, anon, authenticated;
grant execute on function public.upec_record_application_fee_payment(uuid,numeric,text,uuid) to service_role;
grant select on public.upec_application_fee_payments to service_role;
grant insert,update,delete on public.upec_application_fee_payments to service_role;
