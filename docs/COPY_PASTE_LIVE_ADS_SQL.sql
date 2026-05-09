-- TALY live ads SQL
-- Paste this into Supabase SQL Editor to make sure the live TALY ads dashboard/draft
-- layer has the Supabase campaign table it expects.
--
-- Important:
-- - The live paid ads checkout uses Base44 functions + Stripe.
-- - This is NOT the large ads/contracts reference schema.
-- - This SQL is idempotent and safe to run if campaigns already exists.

begin;

create extension if not exists pgcrypto;

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  name text,
  campaign_type text,
  budget integer,
  duration integer,
  status text default 'draft',
  paid boolean default false,
  created_at timestamptz default now()
);

alter table public.campaigns
  add column if not exists user_id uuid,
  add column if not exists name text,
  add column if not exists campaign_type text,
  add column if not exists budget integer,
  add column if not exists duration integer,
  add column if not exists status text default 'draft',
  add column if not exists paid boolean default false,
  add column if not exists created_at timestamptz default now();

do $$
declare
  campaigns_table_oid oid := to_regclass('public.campaigns');
begin
  if campaigns_table_oid is not null
    and not exists (
    select 1
    from pg_constraint
    where conname = 'campaigns_user_id_fkey'
      and conrelid = campaigns_table_oid
  ) then
    alter table public.campaigns
      add constraint campaigns_user_id_fkey
      foreign key (user_id)
      references public.users(id)
      on delete cascade;
  end if;
end $$;

create index if not exists campaigns_user_created_at_idx
  on public.campaigns (user_id, created_at desc);

create index if not exists campaigns_user_status_idx
  on public.campaigns (user_id, status, created_at desc);

create index if not exists campaigns_paid_status_idx
  on public.campaigns (paid, status, created_at desc);

alter table public.campaigns enable row level security;

drop policy if exists "Users can access own campaigns" on public.campaigns;
create policy "Users can access own campaigns"
on public.campaigns
for select
using (auth.uid() = user_id);

drop policy if exists "Users can insert own campaigns" on public.campaigns;
create policy "Users can insert own campaigns"
on public.campaigns
for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update own campaigns" on public.campaigns;
create policy "Users can update own campaigns"
on public.campaigns
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

commit;
