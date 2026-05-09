begin;

create extension if not exists pgcrypto;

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

commit;
