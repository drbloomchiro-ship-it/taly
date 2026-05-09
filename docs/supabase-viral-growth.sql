begin;

create extension if not exists pgcrypto;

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

commit;
