-- Repair monthly receipt review metadata for databases where the evidence table
-- existed before the complete review columns were provisioned.
alter table public.upec_monthly_payment_evidence
  add column if not exists rejection_reason text,
  add column if not exists reviewed_by uuid references public.local_accounts(id),
  add column if not exists reviewed_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='upec_monthly_evidence_review_consistency'
      and conrelid='public.upec_monthly_payment_evidence'::regclass
  ) then
    alter table public.upec_monthly_payment_evidence
      add constraint upec_monthly_evidence_review_consistency check (
        (review_status='pending' and reviewed_by is null and reviewed_at is null and rejection_reason is null)
        or (review_status='approved' and reviewed_by is not null and reviewed_at is not null and rejection_reason is null)
        or (review_status='rejected' and reviewed_by is not null and reviewed_at is not null and rejection_reason is not null)
      );
  end if;
end $$;
