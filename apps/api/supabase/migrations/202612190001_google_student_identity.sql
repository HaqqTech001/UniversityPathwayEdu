-- Link verified Google identities to existing UPEC student accounts.
-- Apply this migration before deploying the Google-auth-enabled API.
ALTER TABLE public.local_accounts
  ADD COLUMN IF NOT EXISTS google_sub text;

CREATE UNIQUE INDEX IF NOT EXISTS local_accounts_google_sub_unique
  ON public.local_accounts (google_sub)
  WHERE google_sub IS NOT NULL;

COMMENT ON COLUMN public.local_accounts.google_sub IS
  'Stable Google subject identifier for a verified Google identity linked to this local student account.';
