-- TALY critical RLS remediation
-- Apply after the base users/payments tables exist. This keeps sensitive user
-- columns private while preserving public creator profile reads.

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
  insert into public.public_profiles (
    id,
    username,
    display_name,
    avatar_url,
    created_at,
    updated_at
  )
  values (
    new.id,
    new.username,
    new.display_name,
    new.avatar_url,
    coalesce(new.created_at, now()),
    now()
  )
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

insert into public.public_profiles (
  id,
  username,
  display_name,
  avatar_url,
  created_at,
  updated_at
)
select
  id,
  username,
  display_name,
  avatar_url,
  coalesce(created_at, now()),
  now()
from public.users
on conflict (id) do update set
  username = excluded.username,
  display_name = excluded.display_name,
  avatar_url = excluded.avatar_url,
  created_at = excluded.created_at,
  updated_at = now();

alter table public.users enable row level security;
alter table public.public_profiles enable row level security;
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

drop policy if exists "payments no client access" on public.payments;
create policy "payments no client access"
on public.payments
for all
to authenticated, anon
using (false)
with check (false);

grant select on public.public_profiles to anon, authenticated;
revoke select on public.users from anon;
