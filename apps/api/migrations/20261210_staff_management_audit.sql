-- Staff administration audit trail. The API service role is the only writer/reader.
create table if not exists public.local_staff_audit_logs (
 id uuid primary key default gen_random_uuid(),
 actor_account_id uuid references public.local_accounts(id) on delete set null,
 target_account_id uuid references public.local_accounts(id) on delete set null,
 action text not null check (action in ('staff_added','role_changed','permissions_changed','staff_activated','staff_deactivated')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists local_staff_audit_logs_created_idx on public.local_staff_audit_logs(created_at desc);
alter table public.local_staff_audit_logs enable row level security;
revoke all on public.local_staff_audit_logs from public, anon, authenticated;
grant all on public.local_staff_audit_logs to service_role;
