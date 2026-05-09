-- TALY optional production SQL bundle
-- Paste into Supabase SQL Editor only if you want to make sure the live app has:
-- 1) battle video upload storage
-- 2) referral and daily streak tables
-- 3) creator wallet transaction and payout ledger tables
--
-- This bundle is intentionally idempotent: it uses IF NOT EXISTS / DROP POLICY IF EXISTS
-- so it is safe to run even if some parts were already added.
-- Do not confuse this with taly-ads-contracts-security-postgres.sql, which is a reference schema.

begin;

create extension if not exists pgcrypto;

-- ============================================================
-- 1) Optional media storage: battle-videos bucket and policies
-- ============================================================

alter table public.battles
  add column if not exists gifts integer default 0,
  add column if not exists clip_length_seconds integer default 0,
  add column if not exists battle_metadata jsonb default '{}'::jsonb;

create table if not exists public.gift_transactions (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid references public.battles(id) on delete set null,
  creator_id uuid references public.users(id) on delete cascade,
  sender_user_id uuid references public.users(id) on delete set null,
  gift_key text not null,
  gift_label text,
  coins integer not null default 0,
  gross_usd numeric not null default 0,
  creator_share_usd numeric not null default 0,
  platform_share_usd numeric not null default 0,
  event_id text unique,
  created_at timestamptz default now()
);

alter table public.gift_transactions
  add column if not exists battle_id uuid,
  add column if not exists creator_id uuid,
  add column if not exists sender_user_id uuid,
  add column if not exists gift_key text,
  add column if not exists gift_label text,
  add column if not exists coins integer default 0,
  add column if not exists gross_usd numeric default 0,
  add column if not exists creator_share_usd numeric default 0,
  add column if not exists platform_share_usd numeric default 0,
  add column if not exists event_id text,
  add column if not exists created_at timestamptz default now();

create table if not exists public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references public.users(id) on delete cascade,
  amount_usd numeric not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'rejected', 'canceled')),
  provider text,
  reference_id text,
  notes text,
  created_at timestamptz default now()
);

alter table public.payout_requests
  add column if not exists creator_id uuid,
  add column if not exists amount_usd numeric default 0,
  add column if not exists status text default 'pending',
  add column if not exists provider text,
  add column if not exists reference_id text,
  add column if not exists notes text,
  add column if not exists created_at timestamptz default now();

create index if not exists gift_transactions_creator_idx
  on public.gift_transactions (creator_id, created_at desc);

create index if not exists gift_transactions_sender_idx
  on public.gift_transactions (sender_user_id, created_at desc);

create index if not exists payout_requests_creator_idx
  on public.payout_requests (creator_id, created_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'battle-videos',
  'battle-videos',
  true,
  5368709120,
  array[
    'video/mp4',
    'video/quicktime',
    'video/x-quicktime',
    'video/mov',
    'video/webm',
    'video/x-m4v',
    'video/3gpp',
    'video/3gpp2',
    'application/quicktime'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table public.gift_transactions enable row level security;
alter table public.payout_requests enable row level security;

drop policy if exists "Creators can access own gift transactions" on public.gift_transactions;
create policy "Creators can access own gift transactions"
on public.gift_transactions
for select
to authenticated
using ((select auth.uid()) = creator_id or (select auth.uid()) = sender_user_id);

drop policy if exists "Signed in users can insert gift transactions" on public.gift_transactions;
create policy "Signed in users can insert gift transactions"
on public.gift_transactions
for insert
to authenticated
with check ((select auth.uid()) = sender_user_id);

drop policy if exists "Creators can access own payout requests" on public.payout_requests;
create policy "Creators can access own payout requests"
on public.payout_requests
for select
to authenticated
using ((select auth.uid()) = creator_id);

drop policy if exists "Creators can insert own payout requests" on public.payout_requests;
create policy "Creators can insert own payout requests"
on public.payout_requests
for insert
to authenticated
with check ((select auth.uid()) = creator_id);

drop policy if exists "Users can upload own battle videos" on storage.objects;
create policy "Users can upload own battle videos"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'battle-videos'
  and (select auth.uid())::text = (storage.foldername(name))[1]
);

drop policy if exists "TALY battle videos are publicly readable" on storage.objects;
drop policy if exists "Battle videos are publicly viewable" on storage.objects;
-- Public bucket access uses the storage public URL, so we intentionally avoid a
-- broad SELECT policy here. That prevents anonymous bucket-wide listing.

drop policy if exists "Users can update own battle videos" on storage.objects;
create policy "Users can update own battle videos"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'battle-videos'
  and (select auth.uid())::text = (storage.foldername(name))[1]
)
with check (
  bucket_id = 'battle-videos'
  and (select auth.uid())::text = (storage.foldername(name))[1]
);

drop policy if exists "Users can delete own battle videos" on storage.objects;
create policy "Users can delete own battle videos"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'battle-videos'
  and (select auth.uid())::text = (storage.foldername(name))[1]
);

-- ============================================================
-- 2) Viral growth: referrals and streaks
-- ============================================================

alter table public.users
  add column if not exists referral_code text,
  add column if not exists boosted boolean not null default false,
  add column if not exists device_fingerprint text;

do $$
begin
  if to_regclass('public.users_referral_code_key') is null then
    execute $idx$
      create unique index if not exists users_referral_code_idx
        on public.users (referral_code)
        where referral_code is not null
    $idx$;
  end if;
end;
$$;

create index if not exists users_device_fingerprint_idx
  on public.users (device_fingerprint)
  where device_fingerprint is not null;

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.users(id) on delete cascade,
  invited_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_activity_type text,
  unique (invited_id)
);

create index if not exists referrals_inviter_id_idx
  on public.referrals (inviter_id, created_at desc);

create index if not exists referrals_status_idx
  on public.referrals (status, created_at desc);

create table if not exists public.streaks (
  user_id uuid primary key references public.users(id) on delete cascade,
  current_streak integer not null default 0,
  last_active_date date
);

alter table public.referrals enable row level security;
alter table public.streaks enable row level security;

drop policy if exists "authenticated users read own referrals" on public.referrals;
create policy "authenticated users read own referrals"
on public.referrals
for select
to authenticated
using ((select auth.uid()) = inviter_id or (select auth.uid()) = invited_id);

drop policy if exists "authenticated users read own streak" on public.streaks;
create policy "authenticated users read own streak"
on public.streaks
for select
to authenticated
using ((select auth.uid()) = user_id);

-- ============================================================
-- 3) Creator wallet: transactions and payouts
-- ============================================================

alter table public.users
  add column if not exists coins_balance integer not null default 0,
  add column if not exists earnings_balance numeric not null default 0,
  add column if not exists earnings_locked numeric not null default 0,
  add column if not exists stripe_account_id text,
  add column if not exists created_at timestamptz not null default now();

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  coins integer not null default 0,
  amount_usd numeric not null default 0,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_id_idx
  on public.transactions (user_id, created_at desc);

create index if not exists transactions_type_status_idx
  on public.transactions (type, status, created_at desc);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  amount numeric not null default 0,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists payouts_user_id_idx
  on public.payouts (user_id, created_at desc);

create index if not exists payouts_status_idx
  on public.payouts (status, created_at desc);

alter table public.transactions enable row level security;
alter table public.payouts enable row level security;

drop policy if exists "authenticated users read own transactions" on public.transactions;
create policy "authenticated users read own transactions"
on public.transactions
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "authenticated users read own payouts" on public.payouts;
create policy "authenticated users read own payouts"
on public.payouts
for select
to authenticated
using ((select auth.uid()) = user_id);

commit;
