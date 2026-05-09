begin;

create extension if not exists pgcrypto;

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
using (auth.uid() = user_id);

drop policy if exists "authenticated users read own payouts" on public.payouts;
create policy "authenticated users read own payouts"
on public.payouts
for select
using (auth.uid() = user_id);

commit;
