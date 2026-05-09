-- COPY/PASTE THIS WHOLE FILE INTO SUPABASE SQL EDITOR
-- TALY live required Supabase bootstrap.
-- Run once, then rerun any time you need to safely repair missing live-app tables, columns, policies, functions, or views.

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

create table if not exists public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  email text,
  agreed_to_terms boolean not null default true,
  terms_version text not null,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists user_consents_user_id_idx
  on public.user_consents (user_id, created_at desc);

create index if not exists user_consents_email_idx
  on public.user_consents (lower(email), created_at desc);

create index if not exists user_consents_terms_version_idx
  on public.user_consents (terms_version, created_at desc);

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  name text,
  campaign_type text,
  budget integer,
  duration integer,
  status text default 'draft',
  paid boolean default false,
  created_at timestamptz default now()
);

alter table public.campaigns
  add column if not exists user_id uuid,
  add column if not exists name text,
  add column if not exists campaign_type text,
  add column if not exists budget integer,
  add column if not exists duration integer,
  add column if not exists status text default 'draft',
  add column if not exists paid boolean default false,
  add column if not exists created_at timestamptz default now();

create table if not exists public.battles (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references public.users(id) on delete cascade,
  title text,
  votes integer default 0,
  views integer default 0,
  likes integer default 0,
  shares integer default 0,
  comments integer default 0,
  watch_time numeric default 0,
  skip_rate numeric default 0,
  final_score numeric default 0,
  distribution_phase text default 'test',
  gifts integer default 0,
  clip_length_seconds integer default 0,
  battle_metadata jsonb default '{}'::jsonb,
  status text default 'active',
  visibility text default 'public',
  creator_upload_sequence integer default 0,
  created_at timestamptz default now()
);

alter table public.battles
  add column if not exists creator_id uuid,
  add column if not exists title text,
  add column if not exists votes integer default 0,
  add column if not exists views integer default 0,
  add column if not exists likes integer default 0,
  add column if not exists shares integer default 0,
  add column if not exists comments integer default 0,
  add column if not exists watch_time numeric default 0,
  add column if not exists skip_rate numeric default 0,
  add column if not exists final_score numeric default 0,
  add column if not exists distribution_phase text default 'test',
  add column if not exists gifts integer default 0,
  add column if not exists clip_length_seconds integer default 0,
  add column if not exists battle_metadata jsonb default '{}'::jsonb,
  add column if not exists status text default 'active',
  add column if not exists visibility text default 'public',
  add column if not exists creator_upload_sequence integer default 0,
  add column if not exists created_at timestamptz default now();

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid references public.battles(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  created_at timestamptz default now()
);

alter table public.votes
  add column if not exists battle_id uuid,
  add column if not exists user_id uuid,
  add column if not exists created_at timestamptz default now();

create table if not exists public.creator_ledger (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references public.users(id) on delete cascade,
  type text,
  amount numeric,
  reference_id uuid,
  created_at timestamptz default now()
);

alter table public.creator_ledger
  add column if not exists creator_id uuid,
  add column if not exists type text,
  add column if not exists amount numeric,
  add column if not exists reference_id uuid,
  add column if not exists created_at timestamptz default now();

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

create table if not exists public.user_follows (
  user_id uuid references public.users(id) on delete cascade,
  handle text not null,
  created_at timestamptz default now(),
  primary key (user_id, handle)
);

alter table public.user_follows
  add column if not exists user_id uuid,
  add column if not exists handle text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.user_battle_collections (
  user_id uuid references public.users(id) on delete cascade,
  battle_id text not null,
  collection_type text not null,
  created_at timestamptz default now(),
  primary key (user_id, battle_id, collection_type)
);

alter table public.user_battle_collections
  add column if not exists user_id uuid,
  add column if not exists battle_id text,
  add column if not exists collection_type text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.battle_comments (
  id uuid primary key default gen_random_uuid(),
  battle_id text not null,
  side text not null,
  user_id uuid references public.users(id) on delete cascade,
  display_name text,
  handle text,
  avatar_url text,
  avatar_seed text,
  verified boolean default false,
  text text not null,
  created_at timestamptz default now()
);

alter table public.battle_comments
  add column if not exists battle_id text,
  add column if not exists side text,
  add column if not exists user_id uuid,
  add column if not exists display_name text,
  add column if not exists handle text,
  add column if not exists avatar_url text,
  add column if not exists avatar_seed text,
  add column if not exists verified boolean default false,
  add column if not exists text text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.taly_ai_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  question text,
  route_selected text,
  prompt_version text,
  assistant_used text,
  outcome_category text,
  metadata_json jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

alter table public.taly_ai_logs
  add column if not exists user_id uuid,
  add column if not exists question text,
  add column if not exists route_selected text,
  add column if not exists prompt_version text,
  add column if not exists assistant_used text,
  add column if not exists outcome_category text,
  add column if not exists metadata_json jsonb default '{}'::jsonb,
  add column if not exists created_at timestamptz default now();

create table if not exists public.followers (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.users(id) on delete cascade,
  following_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz default now(),
  unique (follower_id, following_id)
);

alter table public.followers
  add column if not exists follower_id uuid,
  add column if not exists following_id uuid,
  add column if not exists created_at timestamptz default now();

create table if not exists public.likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id text not null,
  created_at timestamptz default now(),
  unique (user_id, video_id)
);

alter table public.likes
  add column if not exists user_id uuid,
  add column if not exists video_id text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id text not null,
  created_at timestamptz default now(),
  unique (user_id, video_id)
);

alter table public.saves
  add column if not exists user_id uuid,
  add column if not exists video_id text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id text not null,
  side text default 'A',
  content text not null,
  display_name text,
  handle text,
  avatar_url text,
  avatar_seed text,
  verified boolean default false,
  created_at timestamptz default now()
);

alter table public.comments
  add column if not exists user_id uuid,
  add column if not exists video_id text,
  add column if not exists side text default 'A',
  add column if not exists content text,
  add column if not exists display_name text,
  add column if not exists handle text,
  add column if not exists avatar_url text,
  add column if not exists avatar_seed text,
  add column if not exists verified boolean default false,
  add column if not exists created_at timestamptz default now();

create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.users(id) on delete cascade,
  blocked_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz default now(),
  unique (blocker_id, blocked_id)
);

alter table public.blocked_users
  add column if not exists blocker_id uuid,
  add column if not exists blocked_id uuid,
  add column if not exists created_at timestamptz default now();

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  actor_user_id uuid references public.users(id) on delete set null,
  type text not null,
  reference_id text,
  title text,
  detail text,
  href text,
  tone text default 'default',
  read boolean default false,
  read_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.notifications
  add column if not exists user_id uuid,
  add column if not exists actor_user_id uuid,
  add column if not exists type text,
  add column if not exists reference_id text,
  add column if not exists title text,
  add column if not exists detail text,
  add column if not exists href text,
  add column if not exists tone text default 'default',
  add column if not exists read boolean default false,
  add column if not exists read_at timestamptz,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

create table if not exists public.inbox_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text,
  reference_id text,
  href text,
  last_message text,
  unread_count integer default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.inbox_threads
  add column if not exists user_id uuid,
  add column if not exists title text,
  add column if not exists reference_id text,
  add column if not exists href text,
  add column if not exists last_message text,
  add column if not exists unread_count integer default 0,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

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

create table if not exists public.legal_document_versions (
  id text primary key,
  document_type text not null check (document_type in ('terms', 'privacy')),
  version text not null,
  content_hash text not null,
  effective_at timestamptz not null,
  archived_html_or_markdown text not null,
  published_url text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists legal_document_versions_document_version_idx
  on public.legal_document_versions (document_type, version);

create table if not exists public.terms_acceptances (
  id text primary key,
  user_id uuid null,
  email text null,
  accepted_at_utc timestamptz not null,
  ip_address text null,
  user_agent text null,
  session_id text null,
  context text not null,
  path text not null,
  terms_version text not null,
  terms_hash text not null,
  privacy_version text not null,
  privacy_hash text not null,
  checkbox_value boolean not null check (checkbox_value is true),
  checkbox_label_text text not null,
  esign_notice_text text not null,
  button_clicked text not null,
  button_label text not null,
  locale text null,
  platform text null,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.terms_acceptances
  add column if not exists user_id uuid,
  add column if not exists email text,
  add column if not exists accepted_at_utc timestamptz,
  add column if not exists ip_address text,
  add column if not exists user_agent text,
  add column if not exists session_id text,
  add column if not exists context text,
  add column if not exists path text,
  add column if not exists terms_version text,
  add column if not exists terms_hash text,
  add column if not exists privacy_version text,
  add column if not exists privacy_hash text,
  add column if not exists checkbox_value boolean,
  add column if not exists checkbox_label_text text,
  add column if not exists esign_notice_text text,
  add column if not exists button_clicked text,
  add column if not exists button_label text,
  add column if not exists locale text,
  add column if not exists platform text,
  add column if not exists created_at timestamptz default timezone('utc', now());

create index if not exists terms_acceptances_user_id_idx
  on public.terms_acceptances (user_id, accepted_at_utc desc);
create index if not exists terms_acceptances_email_idx
  on public.terms_acceptances (lower(email), accepted_at_utc desc);
create index if not exists terms_acceptances_context_idx
  on public.terms_acceptances (context, accepted_at_utc desc);
create index if not exists terms_acceptances_terms_version_idx
  on public.terms_acceptances (terms_version, accepted_at_utc desc);
create index if not exists terms_acceptances_privacy_version_idx
  on public.terms_acceptances (privacy_version, accepted_at_utc desc);
create index if not exists terms_acceptances_path_idx
  on public.terms_acceptances (path, accepted_at_utc desc);

create or replace view public.legal_acceptance_audit_view
with (security_invoker = true) as
select
  acceptance.id,
  acceptance.user_id,
  acceptance.email,
  acceptance.accepted_at_utc,
  acceptance.ip_address,
  acceptance.user_agent,
  acceptance.session_id,
  acceptance.context,
  acceptance.path,
  acceptance.terms_version,
  acceptance.terms_hash,
  acceptance.privacy_version,
  acceptance.privacy_hash,
  acceptance.button_clicked,
  acceptance.locale,
  acceptance.platform
from public.terms_acceptances as acceptance;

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
set search_path = public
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

drop trigger if exists creator_agreement_acceptance_audit_trigger on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptance_audit_trigger
after insert on public.creator_agreement_acceptances
for each row
execute function public.taly_log_creator_agreement_acceptance();

create or replace function public.taly_creator_agreement_admin_summary(
  search_text text default null,
  agreement_version_filter text default null,
  accepted_from_filter timestamptz default null,
  accepted_to_filter timestamptz default null,
  country_filter text default null,
  typed_name_present_filter boolean default null,
  consent_checkbox_filter boolean default null
)
returns table (
  total_acceptances bigint,
  unique_creators bigint,
  latest_agreement_version text,
  acceptances_last_7_days bigint
)
language sql
security definer
set search_path = public
as $$
  with filtered as (
    select *
    from public.creator_agreement_acceptances
    where (
      search_text is null
      or search_text = ''
      or user_id::text = search_text
      or coalesce(username, '') ilike '%' || search_text || '%'
      or coalesce(display_name, '') ilike '%' || search_text || '%'
      or coalesce(full_name, '') ilike '%' || search_text || '%'
    )
      and (agreement_version_filter is null or agreement_version = agreement_version_filter)
      and (accepted_from_filter is null or accepted_at_utc >= accepted_from_filter)
      and (accepted_to_filter is null or accepted_at_utc <= accepted_to_filter)
      and (country_filter is null or country = country_filter)
      and (typed_name_present_filter is null or typed_name_present = typed_name_present_filter)
      and (consent_checkbox_filter is null or checkbox_value = consent_checkbox_filter)
  )
  select
    count(*)::bigint as total_acceptances,
    count(distinct user_id)::bigint as unique_creators,
    coalesce(
      (select agreement_version from filtered order by accepted_at_utc desc nulls last limit 1),
      'creator-agreement-v1'
    ) as latest_agreement_version,
    count(*) filter (
      where accepted_at_utc >= timezone('utc', now()) - interval '7 days'
    )::bigint as acceptances_last_7_days
  from filtered;
$$;

revoke execute on function public.taly_log_creator_agreement_acceptance()
  from PUBLIC, anon, authenticated;
revoke execute on function public.taly_creator_agreement_admin_summary(text, text, timestamptz, timestamptz, text, boolean, boolean)
  from PUBLIC, anon, authenticated;
grant execute on function public.taly_creator_agreement_admin_summary(text, text, timestamptz, timestamptz, text, boolean, boolean)
  to service_role;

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
set search_path = public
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
alter table public.user_consents enable row level security;
alter table public.campaigns enable row level security;
alter table public.battles enable row level security;
alter table public.votes enable row level security;
alter table public.creator_ledger enable row level security;
alter table public.user_app_state enable row level security;
alter table public.user_follows enable row level security;
alter table public.user_battle_collections enable row level security;
alter table public.battle_comments enable row level security;
alter table public.taly_ai_logs enable row level security;
alter table public.followers enable row level security;
alter table public.likes enable row level security;
alter table public.saves enable row level security;
alter table public.comments enable row level security;
alter table public.blocked_users enable row level security;
alter table public.payments enable row level security;

drop policy if exists "authenticated users read own user consents" on public.user_consents;
create policy "authenticated users read own user consents"
on public.user_consents
for select
to authenticated
using ((select auth.uid()) = user_id);
alter table public.notifications enable row level security;
alter table public.inbox_threads enable row level security;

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

drop policy if exists "payments no client access" on public.payments;
create policy "payments no client access"
on public.payments
for all
to authenticated, anon
using (false)
with check (false);

grant select on public.public_profiles to anon, authenticated;
revoke select on public.users from anon;

drop policy if exists "Users can access own campaigns" on public.campaigns;
create policy "Users can access own campaigns"
on public.campaigns
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own campaigns" on public.campaigns;
create policy "Users can insert own campaigns"
on public.campaigns
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own campaigns" on public.campaigns;
create policy "Users can update own campaigns"
on public.campaigns
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can access own battles" on public.battles;
create policy "Users can access own battles"
on public.battles
for select
to authenticated
using ((select auth.uid()) = creator_id);

drop policy if exists "Users can insert own battles" on public.battles;
create policy "Users can insert own battles"
on public.battles
for insert
to authenticated
with check ((select auth.uid()) = creator_id);

drop policy if exists "Users can update own battles" on public.battles;
create policy "Users can update own battles"
on public.battles
for update
to authenticated
using ((select auth.uid()) = creator_id)
with check ((select auth.uid()) = creator_id);

drop policy if exists "Users can access own creator ledger" on public.creator_ledger;
create policy "Users can access own creator ledger"
on public.creator_ledger
for select
to authenticated
using ((select auth.uid()) = creator_id);

drop policy if exists "Users can access own app state" on public.user_app_state;
create policy "Users can access own app state"
on public.user_app_state
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own app state" on public.user_app_state;
create policy "Users can insert own app state"
on public.user_app_state
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own app state" on public.user_app_state;
create policy "Users can update own app state"
on public.user_app_state
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can access own follows" on public.user_follows;
create policy "Users can access own follows"
on public.user_follows
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own follows" on public.user_follows;
create policy "Users can insert own follows"
on public.user_follows
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own follows" on public.user_follows;
create policy "Users can delete own follows"
on public.user_follows
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can access own collections" on public.user_battle_collections;
create policy "Users can access own collections"
on public.user_battle_collections
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own collections" on public.user_battle_collections;
create policy "Users can insert own collections"
on public.user_battle_collections
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own collections" on public.user_battle_collections;
create policy "Users can delete own collections"
on public.user_battle_collections
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can access own comments" on public.battle_comments;
create policy "Users can access own comments"
on public.battle_comments
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own comments" on public.battle_comments;
create policy "Users can insert own comments"
on public.battle_comments
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own comments" on public.battle_comments;
create policy "Users can delete own comments"
on public.battle_comments
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can access own TALY AI logs" on public.taly_ai_logs;
create policy "Users can access own TALY AI logs"
on public.taly_ai_logs
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own TALY AI logs" on public.taly_ai_logs;
create policy "Users can insert own TALY AI logs"
on public.taly_ai_logs
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "public can read followers" on public.followers;
create policy "public can read followers"
on public.followers
for select
using (true);

drop policy if exists "authenticated manage own follows" on public.followers;
drop policy if exists "authenticated insert own follows" on public.followers;
drop policy if exists "authenticated update own follows" on public.followers;
drop policy if exists "authenticated delete own follows" on public.followers;
create policy "authenticated insert own follows"
on public.followers
for insert
to authenticated
with check ((select auth.uid()) = follower_id);

create policy "authenticated update own follows"
on public.followers
for update
to authenticated
using ((select auth.uid()) = follower_id)
with check ((select auth.uid()) = follower_id);

create policy "authenticated delete own follows"
on public.followers
for delete
to authenticated
using ((select auth.uid()) = follower_id);

drop policy if exists "public can read likes" on public.likes;
create policy "public can read likes"
on public.likes
for select
using (true);

drop policy if exists "authenticated manage own likes" on public.likes;
drop policy if exists "authenticated insert own likes" on public.likes;
drop policy if exists "authenticated update own likes" on public.likes;
drop policy if exists "authenticated delete own likes" on public.likes;
create policy "authenticated insert own likes"
on public.likes
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "authenticated update own likes"
on public.likes
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "authenticated delete own likes"
on public.likes
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "public can read saves" on public.saves;
create policy "public can read saves"
on public.saves
for select
using (true);

drop policy if exists "authenticated manage own saves" on public.saves;
drop policy if exists "authenticated insert own saves" on public.saves;
drop policy if exists "authenticated update own saves" on public.saves;
drop policy if exists "authenticated delete own saves" on public.saves;
create policy "authenticated insert own saves"
on public.saves
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "authenticated update own saves"
on public.saves
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "authenticated delete own saves"
on public.saves
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "public can read comments" on public.comments;
create policy "public can read comments"
on public.comments
for select
using (true);

drop policy if exists "authenticated manage own comments" on public.comments;
drop policy if exists "authenticated insert own comments" on public.comments;
drop policy if exists "authenticated update own comments" on public.comments;
drop policy if exists "authenticated delete own comments" on public.comments;
create policy "authenticated insert own comments"
on public.comments
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "authenticated update own comments"
on public.comments
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "authenticated delete own comments"
on public.comments
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "authenticated read blocked users" on public.blocked_users;
create policy "authenticated read blocked users"
on public.blocked_users
for select
to authenticated
using (true);

drop policy if exists "authenticated manage own blocked users" on public.blocked_users;
drop policy if exists "authenticated insert own blocked users" on public.blocked_users;
drop policy if exists "authenticated update own blocked users" on public.blocked_users;
drop policy if exists "authenticated delete own blocked users" on public.blocked_users;
create policy "authenticated insert own blocked users"
on public.blocked_users
for insert
to authenticated
with check ((select auth.uid()) = blocker_id);

create policy "authenticated update own blocked users"
on public.blocked_users
for update
to authenticated
using ((select auth.uid()) = blocker_id)
with check ((select auth.uid()) = blocker_id);

create policy "authenticated delete own blocked users"
on public.blocked_users
for delete
to authenticated
using ((select auth.uid()) = blocker_id);

drop policy if exists "authenticated read own notifications" on public.notifications;
create policy "authenticated read own notifications"
on public.notifications
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "authenticated manage own notifications" on public.notifications;
drop policy if exists "authenticated insert own notifications" on public.notifications;
drop policy if exists "authenticated update own notifications" on public.notifications;
drop policy if exists "authenticated delete own notifications" on public.notifications;
create policy "authenticated insert own notifications"
on public.notifications
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "authenticated update own notifications"
on public.notifications
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "authenticated delete own notifications"
on public.notifications
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "authenticated read own inbox threads" on public.inbox_threads;
create policy "authenticated read own inbox threads"
on public.inbox_threads
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "authenticated manage own inbox threads" on public.inbox_threads;
drop policy if exists "authenticated insert own inbox threads" on public.inbox_threads;
drop policy if exists "authenticated update own inbox threads" on public.inbox_threads;
drop policy if exists "authenticated delete own inbox threads" on public.inbox_threads;
create policy "authenticated insert own inbox threads"
on public.inbox_threads
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "authenticated update own inbox threads"
on public.inbox_threads
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "authenticated delete own inbox threads"
on public.inbox_threads
for delete
to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.taly_compute_battle_final_score(
  battle_votes integer,
  battle_likes integer,
  battle_shares integer,
  battle_comments integer,
  battle_watch_time numeric,
  battle_skip_rate numeric,
  battle_created_at timestamptz,
  battle_status text,
  battle_visibility text,
  is_new_creator boolean
)
returns table (
  base_score numeric,
  time_boost numeric,
  battle_boost numeric,
  new_user_boost numeric,
  penalties numeric,
  final_score numeric,
  distribution_phase text
)
language sql
set search_path = public
as $$
  with score_parts as (
    select
      (
        (coalesce(battle_votes, 0) * 3) +
        (coalesce(battle_likes, 0) * 2) +
        (coalesce(battle_shares, 0) * 4) +
        (coalesce(battle_comments, 0) * 2) +
        (coalesce(battle_watch_time, 0) * 0.5)
      )::numeric as base_score,
      (100 / (greatest(extract(epoch from (now() - coalesce(battle_created_at, now()))) / 3600, 0) + 2))::numeric as time_boost,
      (
        case
          when lower(coalesce(battle_visibility, 'public')) = 'private' then 0
          when lower(coalesce(battle_status, 'active')) in ('closed', 'archived', 'resolved') then 0
          else 30
        end
      )::numeric as battle_boost,
      (case when is_new_creator then 50 else 0 end)::numeric as new_user_boost,
      (case when coalesce(battle_skip_rate, 0) > 80 then 50 else 0 end)::numeric as penalties
  ),
  scored as (
    select
      base_score,
      time_boost,
      battle_boost,
      new_user_boost,
      penalties,
      (base_score + time_boost + battle_boost + new_user_boost - penalties)::numeric as final_score
    from score_parts
  )
  select
    base_score,
    time_boost,
    battle_boost,
    new_user_boost,
    penalties,
    final_score,
    case
      when coalesce(battle_votes, 0) < 100 and coalesce(battle_likes, 0) + coalesce(battle_shares, 0) + coalesce(battle_comments, 0) < 100 then 'test'
      when final_score >= 1200 then 'viral'
      when final_score >= 300 then 'boost'
      else 'test'
    end as distribution_phase
  from scored;
$$;

create or replace function public.taly_refresh_battle_distribution_fields()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  score_row record;
begin
  select *
  into score_row
  from public.taly_compute_battle_final_score(
    new.votes,
    new.likes,
    new.shares,
    new.comments,
    new.watch_time,
    new.skip_rate,
    new.created_at,
    coalesce(new.status, 'active'),
    coalesce(new.visibility, 'public'),
    coalesce(new.creator_upload_sequence, 0) <= 1
  );

  new.final_score := coalesce(score_row.final_score, 0);
  new.distribution_phase := coalesce(score_row.distribution_phase, 'test');

  return new;
end;
$$;

drop trigger if exists taly_battle_distribution_fields on public.battles;
create trigger taly_battle_distribution_fields
before insert or update of votes, likes, shares, comments, watch_time, skip_rate, created_at, status, visibility
on public.battles
for each row
execute function public.taly_refresh_battle_distribution_fields();

create or replace view public.battle_distribution_feed
with (security_invoker = true) as
select
  public.battles.*,
  public.battles.final_score as "finalScore"
from public.battles
order by public.battles.final_score desc;

-- Keep fresh SQL Editor bootstraps aligned with Supabase lint 0005 cleanup.
do $$
declare
  linter_index_name text;
begin
  foreach linter_index_name in array array[
    'account_deletion_requests_user_id_idx',
    'account_strikes_active_expires_idx',
    'account_strikes_entry_id_idx',
    'account_strikes_issued_by_idx',
    'ad_campaign_audit_events_campaign_idx',
    'ad_campaign_audit_events_type_idx',
    'ad_campaign_audit_events_user_idx',
    'ad_clicks_campaign_id_idx',
    'ad_clicks_creative_id_idx',
    'ad_clicks_user_id_idx',
    'ad_creatives_campaign_id_idx',
    'ad_disclosure_records_campaign_idx',
    'ad_disclosure_records_user_id_idx',
    'ad_impressions_campaign_id_idx',
    'ad_impressions_creative_id_idx',
    'ad_impressions_user_id_idx',
    'admin_audit_log_created_idx',
    'advertiser_terms_acceptances_campaign_idx',
    'advertiser_terms_acceptances_email_idx',
    'advertiser_terms_acceptances_user_idx',
    'battle_comments_battle_id_idx',
    'battle_comments_created_at_idx',
    'battles_distribution_phase_idx',
    'battles_winner_id_idx',
    'blocks_blocked_id_idx',
    'campaigns_paid_status_idx',
    'campaigns_user_status_idx',
    'comments_author_id_idx',
    'comments_video_idx',
    'competition_memberships_competition_idx',
    'competition_memberships_user_idx',
    'content_appeals_appellant_id_idx',
    'creator_agreement_acceptances_country_idx',
    'creator_agreement_acceptances_display_name_idx',
    'creator_agreement_acceptances_email_idx',
    'creator_agreement_acceptances_username_idx',
    'creator_agreement_audit_events_acceptance_idx',
    'creator_agreement_audit_events_user_id_idx',
    'creator_earnings_ledger_creator_id_idx',
    'creator_gifts_creator_id_idx',
    'creator_gifts_entry_id_idx',
    'creator_gifts_sender_id_idx',
    'creator_payout_audit_logs_created_at_idx',
    'creator_payout_audit_logs_stripe_account_id_idx',
    'entries_removed_by_idx',
    'entry_comments_user_id_idx',
    'entry_reports_status_created_idx',
    'entry_shares_user_id_idx',
    'follows_following_id_idx',
    'idx_entries_status',
    'idx_notifications_user_id',
    'idx_reports_status',
    'idx_votes_competition_id',
    'idx_votes_entry_id',
    'ip_reports_reporter_id_idx',
    'leaderboard_events_competition_id_idx',
    'leaderboard_events_entry_id_idx',
    'leaderboard_events_profile_id_idx',
    'matchups_entry_a_id_idx',
    'matchups_entry_b_id_idx',
    'matchups_winner_entry_id_idx',
    'notifications_entry_id_idx',
    'payments_created_at_idx',
    'payments_type_payment_intent_idx',
    'payments_user_type_created_at_idx',
    'payouts_status_idx',
    'payouts_user_id_idx',
    'reports_reporter_id_idx',
    'subscriptions_user_id_idx',
    'support_cases_status_updated_idx',
    'terms_acceptances_context_idx',
    'terms_acceptances_created_at_idx',
    'terms_acceptances_email_idx',
    'terms_acceptances_path_idx',
    'terms_acceptances_privacy_version_idx',
    'terms_acceptances_terms_version_idx',
    'transactions_type_status_idx',
    'transactions_user_id_idx',
    'user_app_state_billing_stripe_customer_idx',
    'user_battle_collections_battle_id_idx',
    'user_consents_email_idx',
    'user_consents_terms_version_idx',
    'user_follows_handle_idx',
    'users_device_fingerprint_idx',
    'users_email_idx',
    'users_username_idx',
    'videos_creator_id_idx',
    'votes_battle_id_idx',
    'votes_battle_side_idx',
    'votes_user_id_idx',
    'votes_voter_id_idx'
  ]
  loop
    execute format('drop index if exists public.%I', linter_index_name);
  end loop;
end;
$$;

commit;
