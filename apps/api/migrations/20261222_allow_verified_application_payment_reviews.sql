-- Keep legacy approved rows readable while supporting the API's canonical verified status.
-- The review handler maps Finance's approved decision to verified.
alter table public.upec_application_payment_evidence
  drop constraint if exists upec_application_payment_evidence_review_status_check;

alter table public.upec_application_payment_evidence
  add constraint upec_application_payment_evidence_review_status_check
  check (review_status in ('pending', 'approved', 'verified', 'rejected'));
