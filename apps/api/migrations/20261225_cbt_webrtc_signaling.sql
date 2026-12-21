-- Short-lived, server-authorised WebRTC signalling. Media itself is peer-to-peer
-- (DTLS-SRTP); SDP/ICE messages are never exposed through the normal event-history API.
create table if not exists public.upec_cbt_media_signals (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.upec_assessment_attempts(id) on delete cascade,
  sender_account_id uuid not null references public.local_accounts(id) on delete cascade,
  recipient_account_id uuid references public.local_accounts(id) on delete cascade,
  sender_role text not null check (sender_role in ('student','staff')),
  message_type text not null check (message_type in ('offer','answer','ice-candidate','hangup')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  constraint upec_cbt_media_signal_payload_object check (jsonb_typeof(payload)='object'),
  constraint upec_cbt_media_signal_payload_size check (octet_length(payload::text)<=65536)
);
create index if not exists upec_cbt_media_signals_attempt_time_idx
  on public.upec_cbt_media_signals(attempt_id,created_at);
create index if not exists upec_cbt_media_signals_recipient_idx
  on public.upec_cbt_media_signals(recipient_account_id,created_at);
alter table public.upec_cbt_media_signals enable row level security;
revoke all on public.upec_cbt_media_signals from anon,authenticated;
grant all on public.upec_cbt_media_signals to service_role;
