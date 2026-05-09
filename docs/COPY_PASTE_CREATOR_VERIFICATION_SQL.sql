-- COPY/PASTE THIS WHOLE FILE INTO SUPABASE SQL EDITOR
-- TALY creator agreement + secure Stripe verification repair packet.
-- Safe to run on an existing TALY Supabase project.

begin;

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key,
  email text,
  display_name text,
  username text,
  avatar_url text,
  stripe_account_id text,
  has_accepted_terms boolean default false,
  accepted_terms_version text,
  created_at timestamptz default now()
);

alter table public.users
  add column if not exists email text,
  add column if not exists display_name text,
  add column if not exists username text,
  add column if not exists avatar_url text,
  add column if not exists stripe_account_id text,
  add column if not exists has_accepted_terms boolean default false,
  add column if not exists accepted_terms_version text,
  add column if not exists created_at timestamptz default now();

create unique index if not exists users_username_unique_idx
  on public.users (lower(username))
  where username is not null;

create table if not exists public.user_app_state (
  user_id uuid primary key references public.users(id) on delete cascade,
  creator_profile jsonb default '{}'::jsonb,
  coin_wallet jsonb default '{}'::jsonb,
  creator_earnings jsonb default '{}'::jsonb,
  creator_monetization jsonb default '{}'::jsonb,
  billing_state jsonb default '{}'::jsonb,
  updated_at timestamptz default now()
);

alter table public.user_app_state
  add column if not exists user_id uuid,
  add column if not exists creator_profile jsonb default '{}'::jsonb,
  add column if not exists coin_wallet jsonb default '{}'::jsonb,
  add column if not exists creator_earnings jsonb default '{}'::jsonb,
  add column if not exists creator_monetization jsonb default '{}'::jsonb,
  add column if not exists billing_state jsonb default '{}'::jsonb,
  add column if not exists updated_at timestamptz default now();

create table if not exists public.creator_agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  email text,
  username text,
  display_name text,
  full_name text not null,
  agreement_version text not null,
  accepted_at_utc timestamptz not null default timezone('utc', now()),
  ip_address text,
  user_agent text,
  country text,
  session_id text,
  context text not null,
  path text not null,
  source_route text,
  checkbox_value boolean not null default true,
  button_clicked text not null,
  acceptance_event_name text,
  electronic_signature_method text,
  typed_name_present boolean not null default true,
  review_completed boolean not null default true,
  review_method text not null,
  locale text,
  platform text,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  constraint creator_agreement_acceptances_version_unique unique (user_id, agreement_version),
  constraint creator_agreement_acceptances_full_name_check check (char_length(trim(full_name)) > 1),
  constraint creator_agreement_acceptances_review_method_check check (review_method in ('scroll', 'view_full_agreement'))
);

alter table public.creator_agreement_acceptances
  add column if not exists email text,
  add column if not exists username text,
  add column if not exists display_name text,
  add column if not exists full_name text,
  add column if not exists agreement_version text,
  add column if not exists accepted_at_utc timestamptz default timezone('utc', now()),
  add column if not exists ip_address text,
  add column if not exists user_agent text,
  add column if not exists country text,
  add column if not exists session_id text,
  add column if not exists context text,
  add column if not exists path text,
  add column if not exists source_route text,
  add column if not exists checkbox_value boolean default true,
  add column if not exists button_clicked text,
  add column if not exists acceptance_event_name text,
  add column if not exists electronic_signature_method text,
  add column if not exists typed_name_present boolean default true,
  add column if not exists review_completed boolean default true,
  add column if not exists review_method text,
  add column if not exists locale text,
  add column if not exists platform text,
  add column if not exists metadata_json jsonb default '{}'::jsonb,
  add column if not exists created_at timestamptz default timezone('utc', now());

create index if not exists creator_agreement_acceptances_user_id_idx
  on public.creator_agreement_acceptances (user_id, accepted_at_utc desc);
create index if not exists creator_agreement_acceptances_email_idx
  on public.creator_agreement_acceptances (email, accepted_at_utc desc);
create index if not exists creator_agreement_acceptances_username_idx
  on public.creator_agreement_acceptances (username, accepted_at_utc desc);
create index if not exists creator_agreement_acceptances_display_name_idx
  on public.creator_agreement_acceptances (display_name, accepted_at_utc desc);
create index if not exists creator_agreement_acceptances_country_idx
  on public.creator_agreement_acceptances (country, accepted_at_utc desc);

create table if not exists public.creator_agreement_audit_events (
  id uuid primary key default gen_random_uuid(),
  acceptance_id uuid not null references public.creator_agreement_acceptances(id) on delete restrict,
  event_type text not null,
  user_id uuid not null references auth.users(id) on delete restrict,
  agreement_version text not null,
  ip_address text,
  timestamp_utc timestamptz not null default timezone('utc', now())
);

alter table public.creator_agreement_audit_events
  add column if not exists acceptance_id uuid,
  add column if not exists event_type text,
  add column if not exists user_id uuid,
  add column if not exists agreement_version text,
  add column if not exists ip_address text,
  add column if not exists timestamp_utc timestamptz default timezone('utc', now());

create index if not exists creator_agreement_audit_events_acceptance_idx
  on public.creator_agreement_audit_events (acceptance_id, timestamp_utc desc);

create or replace function public.taly_prevent_creator_agreement_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'creator agreement records are immutable';
end;
$$;

drop trigger if exists creator_agreement_acceptances_no_update on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptances_no_update
before update on public.creator_agreement_acceptances
for each row
execute function public.taly_prevent_creator_agreement_mutation();

drop trigger if exists creator_agreement_acceptances_no_delete on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptances_no_delete
before delete on public.creator_agreement_acceptances
for each row
execute function public.taly_prevent_creator_agreement_mutation();

drop trigger if exists creator_agreement_audit_events_no_update on public.creator_agreement_audit_events;
create trigger creator_agreement_audit_events_no_update
before update on public.creator_agreement_audit_events
for each row
execute function public.taly_prevent_creator_agreement_mutation();

drop trigger if exists creator_agreement_audit_events_no_delete on public.creator_agreement_audit_events;
create trigger creator_agreement_audit_events_no_delete
before delete on public.creator_agreement_audit_events
for each row
execute function public.taly_prevent_creator_agreement_mutation();

create or replace function public.taly_log_creator_agreement_acceptance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.creator_agreement_audit_events (
    acceptance_id,
    event_type,
    user_id,
    agreement_version,
    ip_address,
    timestamp_utc
  )
  values (
    new.id,
    'creator_agreement_esigned',
    new.user_id,
    new.agreement_version,
    new.ip_address,
    new.accepted_at_utc
  );

  return new;
end;
$$;

revoke execute on function public.taly_log_creator_agreement_acceptance()
  from PUBLIC, anon, authenticated;

drop trigger if exists creator_agreement_acceptance_audit_trigger on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptance_audit_trigger
after insert on public.creator_agreement_acceptances
for each row
execute function public.taly_log_creator_agreement_acceptance();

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

alter table public.creator_payout_audit_logs
  add column if not exists user_id uuid,
  add column if not exists stripe_account_id text,
  add column if not exists event_name text,
  add column if not exists payout_status text,
  add column if not exists metadata_json jsonb default '{}'::jsonb,
  add column if not exists created_at timestamptz default now();

create index if not exists creator_payout_audit_logs_user_id_idx
  on public.creator_payout_audit_logs (user_id);
create index if not exists creator_payout_audit_logs_stripe_account_id_idx
  on public.creator_payout_audit_logs (stripe_account_id);
create index if not exists creator_payout_audit_logs_created_at_idx
  on public.creator_payout_audit_logs (created_at desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  stripe_session_id text not null unique,
  amount integer not null default 0,
  type text not null check (type in ('coins', 'plan')),
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.payments
  add column if not exists user_id uuid,
  add column if not exists stripe_session_id text,
  add column if not exists amount integer default 0,
  add column if not exists type text,
  add column if not exists metadata jsonb default '{}'::jsonb,
  add column if not exists created_at timestamptz default timezone('utc', now());

create index if not exists payments_user_id_idx on public.payments (user_id);
create index if not exists payments_type_idx on public.payments (type);
create index if not exists payments_created_at_idx on public.payments (created_at desc);

create table if not exists public.public_profiles (
  id uuid primary key references public.users(id) on delete cascade,
  username text,
  display_name text,
  avatar_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create unique index if not exists public_profiles_username_unique_idx
  on public.public_profiles (lower(username))
  where username is not null;

create or replace function public.sync_public_profile_from_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.public_profiles (id, username, display_name, avatar_url, created_at, updated_at)
  values (new.id, new.username, new.display_name, new.avatar_url, coalesce(new.created_at, now()), now())
  on conflict (id) do update set
    username = excluded.username,
    display_name = excluded.display_name,
    avatar_url = excluded.avatar_url,
    created_at = excluded.created_at,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists users_sync_public_profile on public.users;
create trigger users_sync_public_profile
after insert or update of username, display_name, avatar_url, created_at
on public.users
for each row
execute function public.sync_public_profile_from_user();

insert into public.public_profiles (id, username, display_name, avatar_url, created_at, updated_at)
select id, username, display_name, avatar_url, coalesce(created_at, now()), now()
from public.users
on conflict (id) do update set
  username = excluded.username,
  display_name = excluded.display_name,
  avatar_url = excluded.avatar_url,
  created_at = excluded.created_at,
  updated_at = now();

alter table public.users enable row level security;
alter table public.public_profiles enable row level security;
alter table public.user_app_state enable row level security;
alter table public.creator_agreement_acceptances enable row level security;
alter table public.creator_agreement_audit_events enable row level security;
alter table public.creator_payout_audit_logs enable row level security;
alter table public.payments enable row level security;

drop policy if exists "public users read users" on public.users;
drop policy if exists "authenticated users read own user row" on public.users;
create policy "authenticated users read own user row"
on public.users
for select
to authenticated
using ((select auth.uid()) = id);

drop policy if exists "authenticated users upsert own user row" on public.users;
drop policy if exists "authenticated users insert own user row" on public.users;
drop policy if exists "authenticated users update own user row" on public.users;
drop policy if exists "authenticated users delete own user row" on public.users;
create policy "authenticated users insert own user row"
on public.users
for insert
to authenticated
with check ((select auth.uid()) = id);

create policy "authenticated users update own user row"
on public.users
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "authenticated users delete own user row"
on public.users
for delete
to authenticated
using ((select auth.uid()) = id);

drop policy if exists "public read public profiles" on public.public_profiles;
create policy "public read public profiles"
on public.public_profiles
for select
to anon, authenticated
using (true);

grant select on public.public_profiles to anon, authenticated;
revoke select on public.users from anon;

drop policy if exists "Users can access own app state" on public.user_app_state;
create policy "Users can access own app state"
on public.user_app_state
for select
using (auth.uid() = user_id);

drop policy if exists "Users can insert own app state" on public.user_app_state;
create policy "Users can insert own app state"
on public.user_app_state
for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update own app state" on public.user_app_state;
create policy "Users can update own app state"
on public.user_app_state
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "creator agreement acceptances no client mutation" on public.creator_agreement_acceptances;
create policy "creator agreement acceptances no client mutation"
on public.creator_agreement_acceptances
for all
to authenticated, anon
using (false)
with check (false);

drop policy if exists "creator agreement audit events no client access" on public.creator_agreement_audit_events;
create policy "creator agreement audit events no client access"
on public.creator_agreement_audit_events
for all
to authenticated, anon
using (false)
with check (false);

drop policy if exists "creator_payout_audit_logs_no_client_access" on public.creator_payout_audit_logs;
create policy "creator_payout_audit_logs_no_client_access"
on public.creator_payout_audit_logs
for all
to authenticated, anon
using (false)
with check (false);

drop policy if exists "payments no client access" on public.payments;
create policy "payments no client access"
on public.payments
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
