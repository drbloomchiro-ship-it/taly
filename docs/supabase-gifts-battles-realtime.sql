begin;

create extension if not exists pgcrypto;

create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.users(id) on delete cascade,
  receiver_id uuid not null references public.users(id) on delete cascade,
  coins integer not null default 0 check (coins > 0),
  battle_id uuid null references public.battles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists gifts_sender_id_idx
  on public.gifts (sender_id, created_at desc);

create index if not exists gifts_receiver_id_idx
  on public.gifts (receiver_id, created_at desc);

create index if not exists gifts_battle_id_idx
  on public.gifts (battle_id, created_at desc);

alter table public.battles
  add column if not exists video_a_id uuid,
  add column if not exists video_b_id uuid,
  add column if not exists creator_a_id uuid references public.users(id) on delete set null,
  add column if not exists creator_b_id uuid references public.users(id) on delete set null,
  add column if not exists coins_a integer not null default 0,
  add column if not exists coins_b integer not null default 0,
  add column if not exists winner_id uuid references public.users(id) on delete set null,
  add column if not exists status text not null default 'live',
  add column if not exists created_at timestamptz not null default now();

create index if not exists battles_status_created_at_idx
  on public.battles (status, created_at desc);

create index if not exists battles_creator_a_idx
  on public.battles (creator_a_id, created_at desc);

create index if not exists battles_creator_b_idx
  on public.battles (creator_b_id, created_at desc);

alter table public.gifts enable row level security;
alter table public.battles enable row level security;

drop policy if exists "authenticated users read gifts" on public.gifts;
create policy "authenticated users read gifts"
on public.gifts
for select
using (auth.role() = 'authenticated');

drop policy if exists "public can read battles" on public.battles;
create policy "public can read battles"
on public.battles
for select
using (true);

do $$
begin
  begin
    alter publication supabase_realtime add table public.gifts;
  exception
    when duplicate_object then null;
    when invalid_object_definition then null;
  end;

  begin
    alter publication supabase_realtime add table public.battles;
  exception
    when duplicate_object then null;
    when invalid_object_definition then null;
  end;
end $$;

commit;
