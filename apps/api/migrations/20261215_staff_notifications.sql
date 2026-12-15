-- Durable staff-facing in-app notifications (for admissions and operational events).
create table if not exists public.upec_staff_notifications (
 id uuid primary key default gen_random_uuid(),
 staff_account_id uuid not null,
 notification_key text not null,
 category text not null check (category in ('application','examination','announcement','system')),
 title text not null check (char_length(title) between 1 and 160),
 body text not null check (char_length(body) between 1 and 2000),
 action_url text,
 read_at timestamptz,
 created_at timestamptz not null default now(),
 unique (staff_account_id, notification_key)
);
create index if not exists upec_staff_notifications_inbox_idx
 on public.upec_staff_notifications(staff_account_id, created_at desc);
alter table public.upec_staff_notifications enable row level security;
revoke all on public.upec_staff_notifications from public, anon, authenticated;
grant all on public.upec_staff_notifications to service_role;
