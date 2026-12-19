-- Preserve support conversation history when a participant deletes a message.
-- Edit/delete timestamps are nullable so existing messages remain unchanged.
alter table public.upec_support_messages
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists upec_support_messages_deleted_at_idx
  on public.upec_support_messages (deleted_at)
  where deleted_at is not null;
