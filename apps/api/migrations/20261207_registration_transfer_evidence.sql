-- Invoice-linked registration bank-transfer evidence with atomic finance review.
create table if not exists public.upec_registration_payment_evidence (
 id uuid primary key default gen_random_uuid(),
 student_account_id uuid not null references public.local_accounts(id) on delete cascade,
 invoice_id uuid not null references public.upec_registration_invoices(id) on delete cascade,
 storage_path text not null unique,
 mime_type text not null check(mime_type in ('application/pdf','image/png','image/jpeg')),
 file_size_bytes integer not null check(file_size_bytes between 1 and 5242880),
 transfer_amount_ngn numeric(12,2) not null check(transfer_amount_ngn>0),
 bank_reference text not null check(length(trim(bank_reference)) between 3 and 120),
 review_status text not null default 'pending' check(review_status in ('pending','approved','rejected')),
 rejection_reason text,
 reviewed_by uuid references public.local_accounts(id),
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 constraint upec_registration_evidence_review_consistency check (
  (review_status='pending' and reviewed_by is null and reviewed_at is null and rejection_reason is null)
  or (review_status='approved' and reviewed_by is not null and reviewed_at is not null and rejection_reason is null)
  or (review_status='rejected' and reviewed_by is not null and reviewed_at is not null and rejection_reason is not null)
 )
);
create index if not exists upec_registration_evidence_review on public.upec_registration_payment_evidence(review_status,created_at desc);
create index if not exists upec_registration_evidence_student on public.upec_registration_payment_evidence(student_account_id,created_at desc);
alter table public.upec_registration_payment_evidence enable row level security;
revoke all on public.upec_registration_payment_evidence from anon,authenticated;

create or replace function public.upec_review_registration_transfer(
 p_evidence_id uuid,p_status text,p_staff_id uuid,p_rejection_reason text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare evidence public.upec_registration_payment_evidence; invoice public.upec_registration_invoices; staff_ok boolean; payment_id uuid;
begin
 if p_status not in ('approved','rejected') then raise exception 'Invalid review status'; end if;
 select exists(select 1 from public.local_staff_members where account_id=p_staff_id and active=true and ('finance.manage'=any(permissions) or role in ('owner','super_admin'))) into staff_ok;
 if not coalesce(staff_ok,false) then raise exception 'Finance permission required' using errcode='42501'; end if;
 select * into evidence from public.upec_registration_payment_evidence where id=p_evidence_id for update;
 if not found then raise exception 'Receipt not found' using errcode='P0002'; end if;
 if evidence.review_status<>'pending' then raise exception 'Receipt already reviewed' using errcode='23505'; end if;
 if p_status='rejected' then
  if length(trim(coalesce(p_rejection_reason,'')))<5 or length(p_rejection_reason)>500 then raise exception 'A rejection reason of 5 to 500 characters is required'; end if;
  update public.upec_registration_payment_evidence set review_status='rejected',reviewed_by=p_staff_id,reviewed_at=now(),rejection_reason=trim(p_rejection_reason) where id=p_evidence_id;
  return jsonb_build_object('receiptId',p_evidence_id,'status','rejected');
 end if;
 select * into invoice from public.upec_registration_invoices where id=evidence.invoice_id and student_account_id=evidence.student_account_id for update;
 if not found then raise exception 'Invoice/student mismatch'; end if;
 if invoice.status='paid' or invoice.amount_paid_ngn+evidence.transfer_amount_ngn>invoice.fee_amount_ngn then raise exception 'Payment exceeds invoice balance'; end if;
 insert into public.upec_registration_payments(invoice_id,amount_ngn,reference,recorded_by)
 values(invoice.id,evidence.transfer_amount_ngn,evidence.bank_reference,p_staff_id)
 returning id into payment_id;
 update public.upec_registration_invoices
 set amount_paid_ngn=amount_paid_ngn+evidence.transfer_amount_ngn,
 status=case when amount_paid_ngn+evidence.transfer_amount_ngn=fee_amount_ngn then 'paid' else 'partial' end
 where id=invoice.id;
 update public.upec_registration_payment_evidence set review_status='approved',reviewed_by=p_staff_id,reviewed_at=now() where id=p_evidence_id;
 return jsonb_build_object('receiptId',p_evidence_id,'status','approved','paymentId',payment_id,'invoiceId',invoice.id);
end $$;
revoke all on function public.upec_review_registration_transfer(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.upec_review_registration_transfer(uuid,text,uuid,text) to service_role;
