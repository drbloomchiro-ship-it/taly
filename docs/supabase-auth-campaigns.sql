create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key,
  email text,
  display_name text,
  username text unique,
  avatar_url text,
  created_at timestamp default now()
);

alter table users add column if not exists stripe_account_id text;

create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  name text,
  campaign_type text,
  budget integer,
  duration integer,
  status text default 'draft',
  paid boolean default false,
  created_at timestamp default now()
);

create table if not exists battles (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references users(id),
  title text,
  votes integer default 0,
  created_at timestamp default now()
);

create table if not exists votes (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid references battles(id),
  user_id uuid,
  created_at timestamp default now()
);

create table if not exists creator_ledger (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid,
  type text,
  amount numeric,
  reference_id uuid,
  created_at timestamp default now()
);

alter table users enable row level security;
alter table campaigns enable row level security;
alter table battles enable row level security;
alter table votes enable row level security;
alter table creator_ledger enable row level security;

create policy "Users can access own profile"
on users
for select
using (auth.uid() = id);

create policy "Users can insert own profile"
on users
for insert
with check (auth.uid() = id);

create policy "Users can update own profile"
on users
for update
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Users can access own campaigns"
on campaigns
for select
using (auth.uid() = user_id);

create policy "Users can insert own campaigns"
on campaigns
for insert
with check (auth.uid() = user_id);

create policy "Users can update own campaigns"
on campaigns
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can access own battles"
on battles
for select
using (auth.uid() = creator_id);

create policy "Users can insert own battles"
on battles
for insert
with check (auth.uid() = creator_id);

create policy "Users can update own battles"
on battles
for update
using (auth.uid() = creator_id)
with check (auth.uid() = creator_id);

create policy "Users can access own creator ledger"
on creator_ledger
for select
using (auth.uid() = creator_id);
