-- Monthly tuition receipt evidence for student bank-transfer submissions.
-- Receipt review is separate from payment posting: only the Finance ledger RPC
-- changes the invoice balance.
create table if not exists public.upec_monthly_payment_evidence (
 id uuid primary key default gen_random_uuid(),
 student_account_id uuid not null references public.local_accounts(id) on delete cascade,
 monthly_fee_id uuid not null references public.upec_student_monthly_fees(id) on delete cascade,
 storage_path text not null unique,
 mime_type text not null check(mime_type in ('application/pdf','image/png','image/jpeg')),
 file_size_bytes integer not null check(file_size_bytes between 1 and 5242880),
 review_status text not null default 'pending' check(review_status in ('pending','approved','rejected')),
 rejection_reason text,
 reviewed_by uuid references public.local_accounts(id),
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 constraint upec_monthly_evidence_review_consistency check (
  (review_status='pending' and reviewed_by is null and reviewed_at is null and rejection_reason is null)
  or (review_status='approved' and reviewed_by is not null and reviewed_at is not null and rejection_reason is null)
  or (review_status='rejected' and reviewed_by is not null and reviewed_at is not null and rejection_reason is not null)
 )
);
create index if not exists upec_monthly_evidence_student on public.upec_monthly_payment_evidence(student_account_id,created_at desc);
create index if not exists upec_monthly_evidence_review on public.upec_monthly_payment_evidence(review_status,created_at desc);
create unique index if not exists upec_monthly_evidence_one_pending_per_invoice
 on public.upec_monthly_payment_evidence(student_account_id,monthly_fee_id)
 where review_status='pending';
alter table public.upec_monthly_payment_evidence enable row level security;
revoke all on public.upec_monthly_payment_evidence from anon,authenticated;
