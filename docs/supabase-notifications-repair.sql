begin;

create extension if not exists pgcrypto;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_user_id uuid null references auth.users(id) on delete set null,
  type text not null default 'system',
  reference_id text null,
  title text not null,
  detail text not null,
  href text null default '/notifications',
  tone text not null default 'default',
  read boolean not null default false,
  read_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.notifications
  add column if not exists actor_user_id uuid null references auth.users(id) on delete set null,
  add column if not exists type text not null default 'system',
  add column if not exists reference_id text null,
  add column if not exists title text not null default 'TALY update',
  add column if not exists detail text not null default 'Activity updated in TALY.',
  add column if not exists href text null default '/notifications',
  add column if not exists tone text not null default 'default',
  add column if not exists read boolean not null default false,
  add column if not exists read_at timestamptz null,
  add column if not exists created_at timestamptz not null default timezone('utc', now()),
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

update public.notifications
set href = '/notifications'
where href is null or btrim(href) = '';

create index if not exists notifications_user_idx
  on public.notifications (user_id, created_at desc);

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, read, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "Users can read own notifications" on public.notifications;
create policy "Users can read own notifications"
on public.notifications
for select
using (auth.uid() = user_id);

drop policy if exists "Users can insert own notifications" on public.notifications;
create policy "Users can insert own notifications"
on public.notifications
for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update own notifications" on public.notifications;
create policy "Users can update own notifications"
on public.notifications
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete own notifications" on public.notifications;
create policy "Users can delete own notifications"
on public.notifications
for delete
using (auth.uid() = user_id);

create table if not exists public.inbox_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  last_message text not null,
  href text not null default '/inbox',
  reference_id text null,
  unread_count integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.inbox_threads
  add column if not exists title text not null default 'TALY thread',
  add column if not exists last_message text not null default 'New TALY activity',
  add column if not exists href text not null default '/inbox',
  add column if not exists reference_id text null,
  add column if not exists unread_count integer not null default 0,
  add column if not exists created_at timestamptz not null default timezone('utc', now()),
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

create index if not exists inbox_threads_user_idx
  on public.inbox_threads (user_id, updated_at desc);

alter table public.inbox_threads enable row level security;

drop policy if exists "Users can read own inbox threads" on public.inbox_threads;
create policy "Users can read own inbox threads"
on public.inbox_threads
for select
using (auth.uid() = user_id);

drop policy if exists "Users can insert own inbox threads" on public.inbox_threads;
create policy "Users can insert own inbox threads"
on public.inbox_threads
for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update own inbox threads" on public.inbox_threads;
create policy "Users can update own inbox threads"
on public.inbox_threads
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete own inbox threads" on public.inbox_threads;
create policy "Users can delete own inbox threads"
on public.inbox_threads
for delete
using (auth.uid() = user_id);

commit;
