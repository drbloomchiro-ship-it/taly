-- TALY ads legal evidence SQL
-- Compact legal/audit layer for live ads without the large enterprise ads/contracts schema.
--
-- Purpose:
-- - Store advertiser terms acceptance / authority to buy ads
-- - Store campaign legal snapshots and disclosure text
-- - Store audit events for checkout, launch, edits, review, and takedown decisions
--
-- Safe to run more than once.

begin;

create extension if not exists pgcrypto;

alter table public.campaigns
  add column if not exists advertiser_legal_name text,
  add column if not exists advertiser_email text,
  add column if not exists advertiser_company text,
  add column if not exists advertiser_website text,
  add column if not exists disclosure_text text default 'Sponsored',
  add column if not exists terms_version text,
  add column if not exists legal_snapshot jsonb default '{}'::jsonb,
  add column if not exists legal_accepted_at timestamptz,
  add column if not exists payment_session_id text,
  add column if not exists updated_at timestamptz default now();

create table if not exists public.advertiser_terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.campaigns(id) on delete set null,
  user_id uuid references public.users(id) on delete set null,
  advertiser_legal_name text,
  advertiser_email text,
  advertiser_company text,
  advertiser_website text,
  terms_version text not null default 'TALY-ADS-v1',
  authority_accepted boolean not null default true,
  disclosure_accepted boolean not null default true,
  prohibited_ads_accepted boolean not null default true,
  refund_policy_accepted boolean not null default true,
  signature_text text,
  ip_address text,
  user_agent text,
  metadata_json jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists advertiser_terms_acceptances_campaign_idx
  on public.advertiser_terms_acceptances (campaign_id, created_at desc);

create index if not exists advertiser_terms_acceptances_user_idx
  on public.advertiser_terms_acceptances (user_id, created_at desc);

create index if not exists advertiser_terms_acceptances_email_idx
  on public.advertiser_terms_acceptances (lower(advertiser_email), created_at desc);

create table if not exists public.ad_campaign_audit_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.campaigns(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  event_type text not null,
  event_summary text,
  actor_type text not null default 'user',
  stripe_session_id text,
  before_json jsonb default '{}'::jsonb,
  after_json jsonb default '{}'::jsonb,
  metadata_json jsonb default '{}'::jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists ad_campaign_audit_events_campaign_idx
  on public.ad_campaign_audit_events (campaign_id, created_at desc);

create index if not exists ad_campaign_audit_events_user_idx
  on public.ad_campaign_audit_events (user_id, created_at desc);

create index if not exists ad_campaign_audit_events_type_idx
  on public.ad_campaign_audit_events (event_type, created_at desc);

create table if not exists public.ad_disclosure_records (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.campaigns(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  placement text not null default 'battle',
  disclosure_text text not null default 'Sponsored',
  destination_url text,
  creative_title text,
  creative_metadata jsonb default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ad_disclosure_records_campaign_idx
  on public.ad_disclosure_records (campaign_id, active, created_at desc);

alter table public.advertiser_terms_acceptances enable row level security;
alter table public.ad_campaign_audit_events enable row level security;
alter table public.ad_disclosure_records enable row level security;

drop policy if exists "advertisers read own terms acceptances" on public.advertiser_terms_acceptances;
create policy "advertisers read own terms acceptances"
on public.advertiser_terms_acceptances
for select
using (auth.uid() = user_id);

drop policy if exists "advertisers insert own terms acceptances" on public.advertiser_terms_acceptances;
create policy "advertisers insert own terms acceptances"
on public.advertiser_terms_acceptances
for insert
with check (auth.uid() = user_id);

drop policy if exists "advertisers read own ad audit events" on public.ad_campaign_audit_events;
create policy "advertisers read own ad audit events"
on public.ad_campaign_audit_events
for select
using (auth.uid() = user_id);

drop policy if exists "advertisers insert own ad audit events" on public.ad_campaign_audit_events;
create policy "advertisers insert own ad audit events"
on public.ad_campaign_audit_events
for insert
with check (auth.uid() = user_id);

drop policy if exists "public can read active ad disclosures" on public.ad_disclosure_records;
create policy "public can read active ad disclosures"
on public.ad_disclosure_records
for select
using (active = true);

drop policy if exists "advertisers manage own ad disclosures" on public.ad_disclosure_records;
create policy "advertisers manage own ad disclosures"
on public.ad_disclosure_records
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

commit;
