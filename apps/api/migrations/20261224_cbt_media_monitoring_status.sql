-- Permission/status telemetry only. This migration does not enable media recording or streaming.
alter table public.upec_assessment_telemetry
  add column if not exists camera_status text not null default 'not_requested' check (camera_status in ('not_requested','requested','active','stopped','denied','unsupported')),
  add column if not exists screen_share_status text not null default 'not_requested' check (screen_share_status in ('not_requested','requested','active','stopped','denied','unsupported')),
  add column if not exists camera_consent_at timestamptz,
  add column if not exists screen_share_consent_at timestamptz,
  add column if not exists media_status_updated_at timestamptz;

-- The unified CBT supports up to 500 questions. Keep telemetry's legacy
-- 0..99 constraint aligned with the platform's current question-count limit.
alter table public.upec_assessment_telemetry
  drop constraint if exists upec_assessment_telemetry_current_question_index_check;

alter table public.upec_assessment_telemetry
  add constraint upec_assessment_telemetry_current_question_index_check
  check (current_question_index is null or current_question_index between 0 and 500);
