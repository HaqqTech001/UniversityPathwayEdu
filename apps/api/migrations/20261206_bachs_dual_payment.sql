-- UPEC dual payment channels: Bachs checkout + manual transfer evidence.
-- Existing registration/monthly ledgers remain authoritative.
create table if not exists public.upec_bachs_checkout_attempts (
 id uuid primary key default gen_random_uuid(),
 student_account_id uuid not null references public.local_accounts(id) on delete cascade,
 invoice_type text not null check(invoice_type in ('registration','monthly')),
 invoice_id uuid not null,
 amount_ngn numeric(12,2) not null check(amount_ngn>0),
 currency text not null default 'NGN' check(currency='NGN'),
 reference text not null unique,
 provider_session_id text unique,
 checkout_url text,
 status text not null default 'pending' check(status in ('pending','paid','failed','expired','review')),
 provider_payment_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists upec_bachs_attempt_student on public.upec_bachs_checkout_attempts(student_account_id,created_at desc);
create index if not exists upec_bachs_attempt_invoice on public.upec_bachs_checkout_attempts(invoice_type,invoice_id,status);
alter table public.upec_bachs_checkout_attempts enable row level security;
revoke all on public.upec_bachs_checkout_attempts from anon,authenticated;

create table if not exists public.upec_bachs_webhook_events (
 event_id text primary key,
 event_type text not null,
 payload jsonb not null,
 received_at timestamptz not null default now(),
 processed_at timestamptz
);
alter table public.upec_bachs_webhook_events enable row level security;
revoke all on public.upec_bachs_webhook_events from anon,authenticated;

alter table public.upec_fee_payments alter column recorded_by drop not null;
alter table public.upec_registration_payments alter column recorded_by drop not null;
alter table public.upec_fee_payments add column if not exists source text not null default 'manual';
alter table public.upec_registration_payments add column if not exists source text not null default 'manual';

create or replace function public.upec_process_bachs_payment(
 p_event_id text,p_event_type text,p_attempt_id uuid,p_amount numeric,p_provider_reference text,p_provider_payment_id text,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $
declare attempt public.upec_bachs_checkout_attempts; bill_month public.upec_student_monthly_fees; bill_reg public.upec_registration_invoices; inserted integer; recorded_reference text;
begin
 -- Claim each authenticated event atomically. An unresolved event has processed_at NULL
 -- and may be retried after reconciliation; a completed event is an idempotent duplicate.
 insert into public.upec_bachs_webhook_events(event_id,event_type,payload,processed_at)
 values(p_event_id,p_event_type,p_payload,null) on conflict(event_id) do nothing;
 get diagnostics inserted = row_count;
 if inserted=0 then
  perform 1 from public.upec_bachs_webhook_events where event_id=p_event_id and processed_at is not null;
  if found then return jsonb_build_object('duplicate',true); end if;
 end if;
 if p_event_type<>'collection.succeeded' then
  insert into public.upec_bachs_webhook_events(event_id,event_type,payload,processed_at)
  values(p_event_id,p_event_type,p_payload,now()) on conflict(event_id) do nothing;
  return jsonb_build_object('ignored',true);
 end if;
 select * into attempt from public.upec_bachs_checkout_attempts where id=p_attempt_id for update;
 if not found then raise exception 'Checkout attempt not found'; end if;
 if attempt.status='paid' then
  insert into public.upec_bachs_webhook_events(event_id,event_type,payload,processed_at)
  values(p_event_id,p_event_type,p_payload,now()) on conflict(event_id) do nothing;
  return jsonb_build_object('duplicate',true);
 end if;
 if p_amount is null or p_amount<=0 or round(p_amount,2)<>round(attempt.amount_ngn,2) then
  update public.upec_bachs_checkout_attempts set status='review',provider_payment_id=p_provider_payment_id,updated_at=now() where id=attempt.id;
  insert into public.upec_bachs_webhook_events(event_id,event_type,payload,processed_at)
  values(p_event_id,p_event_type,p_payload,now()) on conflict(event_id) do nothing;
  return jsonb_build_object('review',true,'reason','Amount mismatch');
 end if;
 recorded_reference:=coalesce(nullif(trim(p_provider_reference),''),attempt.reference);
 if attempt.invoice_type='monthly' then
  select * into bill_month from public.upec_student_monthly_fees where id=attempt.invoice_id and student_account_id=attempt.student_account_id for update;
  if not found or bill_month.status='waived' or bill_month.amount_paid_ngn+p_amount>bill_month.amount_due_ngn then raise exception 'Monthly invoice mismatch or overpayment'; end if;
  insert into public.upec_fee_payments(invoice_id,amount_ngn,reference,recorded_by)
  values(attempt.invoice_id,p_amount,recorded_reference,null);
  update public.upec_student_monthly_fees set amount_paid_ngn=bill_month.amount_paid_ngn+p_amount,status=case when bill_month.amount_paid_ngn+p_amount=bill_month.amount_due_ngn then 'paid' else 'partial' end where id=attempt.invoice_id;
 else
  select * into bill_reg from public.upec_registration_invoices where id=attempt.invoice_id and student_account_id=attempt.student_account_id for update;
  if not found or bill_reg.amount_paid_ngn+p_amount>bill_reg.fee_amount_ngn then raise exception 'Registration invoice mismatch or overpayment'; end if;
  insert into public.upec_registration_payments(invoice_id,amount_ngn,reference,recorded_by)
  values(attempt.invoice_id,p_amount,recorded_reference,null);
  update public.upec_registration_invoices set amount_paid_ngn=bill_reg.amount_paid_ngn+p_amount,status=case when bill_reg.amount_paid_ngn+p_amount=fee_amount_ngn then 'paid' else 'partial' end where id=attempt.invoice_id;
 end if;
 update public.upec_bachs_checkout_attempts set status='paid',provider_payment_id=p_provider_payment_id,updated_at=now() where id=attempt.id;
 insert into public.upec_bachs_webhook_events(event_id,event_type,payload,processed_at)
 values(p_event_id,p_event_type,p_payload,now()) on conflict(event_id) do nothing;
 return jsonb_build_object('paid',true,'attemptId',attempt.id);
end $;
revoke all on function public.upec_process_bachs_payment(text,text,uuid,numeric,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.upec_process_bachs_payment(text,text,uuid,numeric,text,text,jsonb) to service_role;
