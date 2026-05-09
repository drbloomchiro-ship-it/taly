create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key,
  username text unique,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz default now()
);

alter table users
  add column if not exists created_at timestamptz default now(),
  add column if not exists email text,
  add column if not exists display_name text,
  add column if not exists avatar_url text;

create unique index if not exists users_username_unique_idx on users (lower(username));

create table if not exists followers (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references users(id) on delete cascade,
  following_id uuid not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists followers_follower_idx on followers (follower_id, created_at desc);
create index if not exists followers_following_idx on followers (following_id, created_at desc);

create table if not exists likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  video_id text not null,
  created_at timestamptz default now(),
  unique (user_id, video_id)
);

create index if not exists likes_video_idx on likes (video_id, created_at desc);
create index if not exists likes_user_idx on likes (user_id, created_at desc);

create table if not exists saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  video_id text not null,
  created_at timestamptz default now(),
  unique (user_id, video_id)
);

create index if not exists saves_video_idx on saves (video_id, created_at desc);
create index if not exists saves_user_idx on saves (user_id, created_at desc);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  video_id text not null,
  side text default 'A' check (side in ('A', 'B')),
  content text not null,
  display_name text,
  handle text,
  avatar_url text,
  avatar_seed text,
  verified boolean default false,
  created_at timestamptz default now()
);

create index if not exists comments_video_idx on comments (video_id, created_at desc);
create index if not exists comments_user_idx on comments (user_id, created_at desc);

create table if not exists blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references users(id) on delete cascade,
  blocked_id uuid not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  unique (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists blocked_users_blocker_idx on blocked_users (blocker_id, created_at desc);
create index if not exists blocked_users_blocked_idx on blocked_users (blocked_id, created_at desc);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  actor_user_id uuid references users(id) on delete set null,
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

create index if not exists notifications_user_idx on notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx on notifications (user_id, read, created_at desc);

create table if not exists inbox_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text,
  reference_id text,
  href text,
  last_message text,
  unread_count integer default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists inbox_threads_user_idx on inbox_threads (user_id, updated_at desc);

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

drop trigger if exists users_sync_public_profile on users;
create trigger users_sync_public_profile
after insert or update of username, display_name, avatar_url, created_at
on users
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

alter table users enable row level security;
alter table public.public_profiles enable row level security;
alter table followers enable row level security;
alter table likes enable row level security;
alter table saves enable row level security;
alter table comments enable row level security;
alter table blocked_users enable row level security;
alter table notifications enable row level security;
alter table inbox_threads enable row level security;

drop policy if exists "public users read users" on users;
drop policy if exists "authenticated users read own user row" on users;
create policy "authenticated users read own user row"
on users
for select
to authenticated
using ((select auth.uid()) = id);

drop policy if exists "authenticated users upsert own user row" on users;
drop policy if exists "authenticated users insert own user row" on users;
drop policy if exists "authenticated users update own user row" on users;
drop policy if exists "authenticated users delete own user row" on users;
create policy "authenticated users insert own user row"
on users
for insert
to authenticated
with check ((select auth.uid()) = id);

create policy "authenticated users update own user row"
on users
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "authenticated users delete own user row"
on users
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
revoke select on users from anon;

drop policy if exists "public can read followers" on followers;
create policy "public can read followers"
on followers
for select
using (true);

drop policy if exists "authenticated manage own follows" on followers;
create policy "authenticated manage own follows"
on followers
for all
using (auth.uid() = follower_id)
with check (auth.uid() = follower_id);

drop policy if exists "public can read likes" on likes;
create policy "public can read likes"
on likes
for select
using (true);

drop policy if exists "authenticated manage own likes" on likes;
create policy "authenticated manage own likes"
on likes
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "public can read saves" on saves;
create policy "public can read saves"
on saves
for select
using (true);

drop policy if exists "authenticated manage own saves" on saves;
create policy "authenticated manage own saves"
on saves
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "public can read comments" on comments;
create policy "public can read comments"
on comments
for select
using (true);

drop policy if exists "authenticated manage own comments" on comments;
create policy "authenticated manage own comments"
on comments
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "authenticated read blocked users" on blocked_users;
create policy "authenticated read blocked users"
on blocked_users
for select
using (auth.role() = 'authenticated');

drop policy if exists "authenticated manage own blocked users" on blocked_users;
create policy "authenticated manage own blocked users"
on blocked_users
for all
using (auth.uid() = blocker_id)
with check (auth.uid() = blocker_id);

drop policy if exists "authenticated read own notifications" on notifications;
create policy "authenticated read own notifications"
on notifications
for select
using (auth.uid() = user_id);

drop policy if exists "authenticated manage own notifications" on notifications;
create policy "authenticated manage own notifications"
on notifications
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "authenticated read own inbox threads" on inbox_threads;
create policy "authenticated read own inbox threads"
on inbox_threads
for select
using (auth.uid() = user_id);

drop policy if exists "authenticated manage own inbox threads" on inbox_threads;
create policy "authenticated manage own inbox threads"
on inbox_threads
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
