create extension if not exists pgcrypto;

alter table if exists user_app_state
  add column if not exists billing_state jsonb default '{}'::jsonb;

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  stripe_session_id text not null unique,
  amount integer not null default 0,
  type text not null check (type in ('coins', 'plan')),
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists payments_user_id_idx on payments (user_id);
create index if not exists payments_type_idx on payments (type);
create index if not exists payments_created_at_idx on payments (created_at desc);
