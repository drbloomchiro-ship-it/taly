create extension if not exists pgcrypto;

alter table battles add column if not exists gifts integer default 0;
alter table battles add column if not exists clip_length_seconds integer default 0;
alter table battles add column if not exists battle_metadata jsonb default '{}'::jsonb;

create table if not exists gift_transactions (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid references battles(id) on delete set null,
  creator_id uuid references users(id) on delete cascade,
  sender_user_id uuid references users(id) on delete set null,
  gift_key text not null,
  gift_label text,
  coins integer not null default 0,
  gross_usd numeric not null default 0,
  creator_share_usd numeric not null default 0,
  platform_share_usd numeric not null default 0,
  event_id text unique,
  created_at timestamp default now()
);

create table if not exists payout_requests (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references users(id) on delete cascade,
  amount_usd numeric not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'rejected', 'canceled')),
  provider text,
  reference_id text,
  notes text,
  created_at timestamp default now()
);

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

alter table gift_transactions enable row level security;
alter table payout_requests enable row level security;

create policy "Creators can access own gift transactions"
on gift_transactions
for select
to authenticated
using ((select auth.uid()) = creator_id or (select auth.uid()) = sender_user_id);

create policy "Signed in users can insert gift transactions"
on gift_transactions
for insert
to authenticated
with check ((select auth.uid()) = sender_user_id);

create policy "Creators can access own payout requests"
on payout_requests
for select
to authenticated
using ((select auth.uid()) = creator_id);

create policy "Creators can insert own payout requests"
on payout_requests
for insert
to authenticated
with check ((select auth.uid()) = creator_id);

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

create policy "Users can delete own battle videos"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'battle-videos'
  and (select auth.uid())::text = (storage.foldername(name))[1]
);
