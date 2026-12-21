-- Permission/status telemetry only. This migration does not enable media recording or streaming.
alter table public.upec_assessment_telemetry
  add column if not exists camera_status text not null default 'not_requested' check (camera_status in ('not_requested','requested','active','stopped','denied','unsupported')),
  add column if not exists screen_share_status text not null default 'not_requested' check (screen_share_status in ('not_requested','requested','active','stopped','denied','unsupported')),
  add column if not exists camera_consent_at timestamptz,
  add column if not exists screen_share_consent_at timestamptz,
  add column if not exists media_status_updated_at timestamptz;
