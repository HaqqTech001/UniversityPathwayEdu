-- Durable OneSignal browser push delivery queue.
create table if not exists public.upec_push_outbox (
 id uuid primary key default gen_random_uuid(),
 dedupe_key text not null unique,
 recipient_account_id uuid not null references public.local_accounts(id) on delete cascade,
 title text not null,
 body text not null,
 url text,
 data jsonb not null default '{}'::jsonb,
 status text not null default 'pending' check(status in ('pending','sending','sent','failed','cancelled')),
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 claimed_until timestamptz,
 last_error text,
 provider_message_id text,
 created_at timestamptz not null default now(),
 sent_at timestamptz
);
create index if not exists upec_push_outbox_due_idx on public.upec_push_outbox(status,next_attempt_at);
create index if not exists upec_push_outbox_recipient_idx on public.upec_push_outbox(recipient_account_id,created_at desc);
alter table public.upec_push_outbox enable row level security;
revoke all on public.upec_push_outbox from public,anon,authenticated;
grant all on public.upec_push_outbox to service_role;

create or replace function public.upec_claim_push_notifications(p_limit integer default 20)
returns setof public.upec_push_outbox
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update public.upec_push_outbox
 set status='failed',claimed_until=null,last_error=coalesce(last_error,'Maximum retries reached')
 where attempts>=5 and (status='pending' or (status='sending' and claimed_until<now()));
 return query
 with chosen as (
  select id from public.upec_push_outbox
  where ((status='pending' and next_attempt_at<=now()) or
         (status='sending' and claimed_until<now()))
    and attempts<5
  order by next_attempt_at,id
  for update skip locked
  limit least(greatest(p_limit,1),50)
 )
 update public.upec_push_outbox o set
  status='sending',attempts=o.attempts+1,claimed_until=now()+interval '3 minutes'
 from chosen where o.id=chosen.id
 returning o.*;
end $$;
revoke all on function public.upec_claim_push_notifications(integer) from public,anon,authenticated;
grant execute on function public.upec_claim_push_notifications(integer) to service_role;
