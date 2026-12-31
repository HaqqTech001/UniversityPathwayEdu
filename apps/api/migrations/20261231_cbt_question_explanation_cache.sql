-- Persist CBT question explanations and topic metadata independently of AI availability.
create table if not exists public.upec_cbt_question_explanation_cache (
  content_fingerprint text primary key,
  prompt text not null,
  options jsonb not null default '{}'::jsonb,
  subject text,
  topic text,
  subtopic text,
  explanation text,
  solution_steps text,
  answer_verified boolean,
  explanation_source text,
  solution_source text,
  topic_source text,
  provider_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint upec_cbt_explanation_fingerprint_format check (content_fingerprint like 'sha256:%')
);
create index if not exists upec_cbt_explanation_subject_topic_idx
  on public.upec_cbt_question_explanation_cache (subject, topic);
alter table public.upec_cbt_question_explanation_cache enable row level security;
revoke all on public.upec_cbt_question_explanation_cache from anon, authenticated;
grant all on public.upec_cbt_question_explanation_cache to service_role;
