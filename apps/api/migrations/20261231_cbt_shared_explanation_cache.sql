-- Shared permanent cache for CBT question explanations and topic metadata.
-- The API service role owns access; students never query this table directly.
create table if not exists public.upec_cbt_question_explanations (
  content_fingerprint text primary key,
  question_prompt text not null default '',
  options jsonb not null default '{}'::jsonb,
  correct_answer text not null default '',
  topic text not null default '',
  subtopic text not null default '',
  explanation text not null default '',
  solution_steps text not null default '',
  answer_verification text not null default 'unverified'
    check (answer_verification in ('verified_by_source','verified_by_ai','needs_review','unverified')),
  explanation_source text not null default '',
  solution_source text not null default '',
  topic_source text not null default '',
  source_provider text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz,
  use_count integer not null default 0 check (use_count >= 0)
);
create index if not exists upec_cbt_question_explanations_updated_idx
  on public.upec_cbt_question_explanations(updated_at desc);
alter table public.upec_cbt_question_explanations enable row level security;
revoke all on public.upec_cbt_question_explanations from anon, authenticated;
