create extension if not exists pgcrypto;

create table if not exists user_app_state (
  user_id uuid primary key references users(id) on delete cascade,
  creator_profile jsonb default '{}'::jsonb,
  coin_wallet jsonb default '{}'::jsonb,
  creator_earnings jsonb default '{}'::jsonb,
  creator_monetization jsonb default '{}'::jsonb,
  updated_at timestamp default now()
);

create table if not exists user_follows (
  user_id uuid references users(id) on delete cascade,
  handle text not null,
  created_at timestamp default now(),
  primary key (user_id, handle)
);

create table if not exists user_battle_collections (
  user_id uuid references users(id) on delete cascade,
  battle_id text not null,
  collection_type text not null check (collection_type in ('liked', 'saved')),
  created_at timestamp default now(),
  primary key (user_id, battle_id, collection_type)
);

create table if not exists battle_comments (
  id uuid primary key default gen_random_uuid(),
  battle_id text not null,
  side text not null check (side in ('A', 'B')),
  user_id uuid references users(id) on delete cascade,
  display_name text,
  handle text,
  avatar_url text,
  avatar_seed text,
  verified boolean default false,
  text text not null,
  created_at timestamp default now()
);

create table if not exists taly_ai_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  question text,
  route_selected text,
  prompt_version text,
  assistant_used text,
  outcome_category text,
  metadata_json jsonb default '{}'::jsonb,
  created_at timestamp default now()
);

alter table user_app_state enable row level security;
alter table user_follows enable row level security;
alter table user_battle_collections enable row level security;
alter table battle_comments enable row level security;
alter table taly_ai_logs enable row level security;

create policy "Users can access own app state"
on user_app_state
for select
using (auth.uid() = user_id);

create policy "Users can insert own app state"
on user_app_state
for insert
with check (auth.uid() = user_id);

create policy "Users can update own app state"
on user_app_state
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can access own follows"
on user_follows
for select
using (auth.uid() = user_id);

create policy "Users can insert own follows"
on user_follows
for insert
with check (auth.uid() = user_id);

create policy "Users can delete own follows"
on user_follows
for delete
using (auth.uid() = user_id);

create policy "Users can access own collections"
on user_battle_collections
for select
using (auth.uid() = user_id);

create policy "Users can insert own collections"
on user_battle_collections
for insert
with check (auth.uid() = user_id);

create policy "Users can delete own collections"
on user_battle_collections
for delete
using (auth.uid() = user_id);

create policy "Users can access own comments"
on battle_comments
for select
using (auth.uid() = user_id);

create policy "Users can insert own comments"
on battle_comments
for insert
with check (auth.uid() = user_id);

create policy "Users can delete own comments"
on battle_comments
for delete
using (auth.uid() = user_id);

create policy "Users can access own TALY AI logs"
on taly_ai_logs
for select
using (auth.uid() = user_id);

create policy "Users can insert own TALY AI logs"
on taly_ai_logs
for insert
with check (auth.uid() = user_id);
