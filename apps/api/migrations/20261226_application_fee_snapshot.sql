-- Preserve the official application fee charged when each receipt is submitted.
-- Existing evidence is intentionally left NULL: historical amounts cannot be
-- reconstructed safely from today's rate table.
alter table public.upec_application_payment_evidence
 add column if not exists amount_ngn numeric(12,2);

alter table public.upec_application_payment_evidence
 add constraint upec_application_payment_evidence_amount_positive
 check(amount_ngn is null or amount_ngn>0);
