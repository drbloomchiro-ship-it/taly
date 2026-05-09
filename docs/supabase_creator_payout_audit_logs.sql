begin;

create extension if not exists pgcrypto;

create table if not exists public.creator_payout_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  stripe_account_id text,
  event_name text not null check (
    event_name in (
      'payout_setup_started',
      'payout_onboarding_redirected',
      'payout_onboarding_returned',
      'payout_status_refreshed',
      'payout_enabled'
    )
  ),
  payout_status text not null check (
    payout_status in (
      'not_started',
      'onboarding_started',
      'onboarding_incomplete',
      'pending_verification',
      'enabled',
      'restricted',
      'rejected'
    )
  ),
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists creator_payout_audit_logs_user_id_idx
  on public.creator_payout_audit_logs (user_id);

create index if not exists creator_payout_audit_logs_stripe_account_id_idx
  on public.creator_payout_audit_logs (stripe_account_id);

create index if not exists creator_payout_audit_logs_created_at_idx
  on public.creator_payout_audit_logs (created_at desc);

alter table public.creator_payout_audit_logs enable row level security;

drop policy if exists "creator_payout_audit_logs_no_client_access" on public.creator_payout_audit_logs;
create policy "creator_payout_audit_logs_no_client_access"
on public.creator_payout_audit_logs
for all
to authenticated, anon
using (false)
with check (false);

create or replace function public.prevent_creator_payout_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'creator_payout_audit_logs is immutable';
end;
$$;

drop trigger if exists creator_payout_audit_logs_no_update on public.creator_payout_audit_logs;
create trigger creator_payout_audit_logs_no_update
before update on public.creator_payout_audit_logs
for each row
execute function public.prevent_creator_payout_audit_log_mutation();

drop trigger if exists creator_payout_audit_logs_no_delete on public.creator_payout_audit_logs;
create trigger creator_payout_audit_logs_no_delete
before delete on public.creator_payout_audit_logs
for each row
execute function public.prevent_creator_payout_audit_log_mutation();

commit;
