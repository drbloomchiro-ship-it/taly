-- TALY scalability hardening
-- Run this after the main TALY bootstrap SQL. It makes votes/gifts database-owned
-- so high-concurrency traffic cannot overwrite counters from another browser.

begin;

create extension if not exists pgcrypto;

alter table public.users
  add column if not exists coins_balance integer not null default 0,
  add column if not exists earnings_balance numeric not null default 0,
  add column if not exists earnings_locked numeric not null default 0,
  add column if not exists total_coins_received integer not null default 0,
  add column if not exists stripe_account_id text;

alter table public.battles
  add column if not exists video_a_id uuid,
  add column if not exists video_b_id uuid,
  add column if not exists creator_a_id uuid references public.users(id) on delete set null,
  add column if not exists creator_b_id uuid references public.users(id) on delete set null,
  add column if not exists coins_a integer not null default 0,
  add column if not exists coins_b integer not null default 0,
  add column if not exists winner_id uuid references public.users(id) on delete set null,
  add column if not exists gifts integer not null default 0,
  add column if not exists status text not null default 'live',
  add column if not exists visibility text not null default 'public',
  add column if not exists battle_metadata jsonb not null default '{}'::jsonb;

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  coins integer not null default 0,
  amount_usd numeric not null default 0,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.users(id) on delete cascade,
  receiver_id uuid not null references public.users(id) on delete cascade,
  coins integer not null default 0 check (coins > 0),
  battle_id uuid null references public.battles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.votes
  add column if not exists side text;

do $$
declare
  votes_table_oid oid := to_regclass('public.votes');
begin
  if votes_table_oid is not null
    and not exists (
    select 1
    from pg_constraint
    where conname = 'votes_side_check'
      and conrelid = votes_table_oid
  ) then
    alter table public.votes
      add constraint votes_side_check check (side in ('A', 'B')) not valid;
  end if;
end $$;

delete from public.votes
where ctid in (
  select vote_ctid
  from (
    select
      ctid as vote_ctid,
      row_number() over (
        partition by battle_id, user_id
        order by created_at desc, id desc
      ) as duplicate_rank
    from public.votes
    where user_id is not null
  ) ranked_votes
  where duplicate_rank > 1
);

create unique index if not exists votes_battle_user_unique_idx
  on public.votes (battle_id, user_id)
  where user_id is not null;

create index if not exists votes_battle_side_idx
  on public.votes (battle_id, side);

create index if not exists battles_public_feed_idx
  on public.battles (visibility, status, final_score desc, created_at desc);

create index if not exists battles_public_video_keyset_idx
  on public.battles ((coalesce(final_score, 0)) desc, created_at desc, id desc)
  where coalesce(visibility, 'public') = 'public'
    and coalesce(status, 'active') in ('active', 'live', 'ended')
    and coalesce(battle_metadata #>> '{contenderA,video}', '') <> ''
    and coalesce(battle_metadata #>> '{contenderB,video}', '') <> '';

create index if not exists battles_status_created_at_idx
  on public.battles (status, created_at desc);

create index if not exists gifts_battle_id_idx
  on public.gifts (battle_id, created_at desc);

create index if not exists gifts_receiver_id_idx
  on public.gifts (receiver_id, created_at desc);

create index if not exists transactions_user_id_idx
  on public.transactions (user_id, created_at desc);

create index if not exists transactions_type_status_idx
  on public.transactions (type, status, created_at desc);

create index if not exists battles_creator_id_created_at_idx
  on public.battles (creator_id, created_at desc);

create index if not exists battles_creator_keyset_idx
  on public.battles (creator_id, created_at desc, id desc);

create index if not exists battles_creator_a_idx
  on public.battles (creator_a_id, created_at desc);

create index if not exists battles_creator_a_keyset_idx
  on public.battles (creator_a_id, created_at desc, id desc);

create index if not exists battles_creator_b_idx
  on public.battles (creator_b_id, created_at desc);

create index if not exists battles_creator_b_keyset_idx
  on public.battles (creator_b_id, created_at desc, id desc);

create index if not exists campaigns_user_created_at_idx
  on public.campaigns (user_id, created_at desc);

create index if not exists campaigns_user_status_idx
  on public.campaigns (user_id, status, created_at desc);

create index if not exists creator_ledger_creator_created_at_idx
  on public.creator_ledger (creator_id, created_at desc);

create index if not exists payments_user_type_created_at_idx
  on public.payments (user_id, type, created_at desc);

create index if not exists payments_type_payment_intent_idx
  on public.payments (type, ((metadata ->> 'paymentIntentId')))
  where metadata ? 'paymentIntentId';

create index if not exists user_app_state_billing_stripe_customer_idx
  on public.user_app_state (((billing_state ->> 'stripeCustomerId')))
  where billing_state ? 'stripeCustomerId';

create index if not exists battle_comments_user_created_at_idx
  on public.battle_comments (user_id, created_at desc);

create index if not exists battle_comments_battle_created_at_idx
  on public.battle_comments (battle_id, created_at desc);

create index if not exists comments_video_created_at_idx
  on public.comments (video_id, created_at desc);

create index if not exists likes_video_created_at_idx
  on public.likes (video_id, created_at desc);

create index if not exists saves_video_created_at_idx
  on public.saves (video_id, created_at desc);

create index if not exists taly_ai_logs_user_created_at_idx
  on public.taly_ai_logs (user_id, created_at desc);

create index if not exists user_follows_user_created_at_idx
  on public.user_follows (user_id, created_at desc);

create index if not exists user_battle_collections_user_created_at_idx
  on public.user_battle_collections (user_id, created_at desc);

alter table public.battles enable row level security;
alter table public.votes enable row level security;
alter table public.gifts enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "public can read battles" on public.battles;
create policy "public can read battles"
on public.battles
for select
to anon, authenticated
using (coalesce(visibility, 'public') = 'public');

drop policy if exists "authenticated users insert own votes" on public.votes;
create policy "authenticated users insert own votes"
on public.votes
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "authenticated users update own votes" on public.votes;
create policy "authenticated users update own votes"
on public.votes
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "authenticated users read gifts" on public.gifts;
create policy "authenticated users read gifts"
on public.gifts
for select
to authenticated
using (true);

drop policy if exists "authenticated users read own transactions" on public.transactions;
create policy "authenticated users read own transactions"
on public.transactions
for select
to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.taly_cast_battle_vote(
  p_battle_id uuid,
  p_user_id uuid,
  p_side text
)
returns public.battles
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_side text := upper(trim(coalesce(p_side, '')));
  votes_a_count integer := 0;
  votes_b_count integer := 0;
  next_battle public.battles;
begin
  if normalized_side not in ('A', 'B') then
    raise exception 'Vote side must be A or B.';
  end if;

  insert into public.votes (battle_id, user_id, side, created_at)
  values (p_battle_id, p_user_id, normalized_side, now())
  on conflict (battle_id, user_id)
  where user_id is not null
  do update set side = excluded.side, created_at = now();

  select count(*) into votes_a_count
  from public.votes
  where battle_id = p_battle_id and side = 'A';

  select count(*) into votes_b_count
  from public.votes
  where battle_id = p_battle_id and side = 'B';

  update public.battles
  set
    votes = votes_a_count + votes_b_count,
    battle_metadata =
      jsonb_set(
        jsonb_set(coalesce(battle_metadata, '{}'::jsonb), '{votesA}', to_jsonb(votes_a_count), true),
        '{votesB}',
        to_jsonb(votes_b_count),
        true
      )
  where id = p_battle_id
  returning * into next_battle;

  if next_battle.id is null then
    raise exception 'Battle not found.';
  end if;

  return next_battle;
end;
$$;

revoke execute on function public.taly_cast_battle_vote(uuid, uuid, text)
  from PUBLIC, anon, authenticated;
grant execute on function public.taly_cast_battle_vote(uuid, uuid, text)
  to service_role;

create or replace function public.taly_get_public_battle_feed(
  p_limit integer default 24,
  p_cursor_score numeric default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null
)
returns table (
  id uuid,
  creator_id uuid,
  creator_a_id uuid,
  creator_b_id uuid,
  title text,
  votes integer,
  views integer,
  likes integer,
  shares integer,
  comments integer,
  gifts integer,
  coins_a integer,
  coins_b integer,
  winner_id uuid,
  status text,
  visibility text,
  clip_length_seconds integer,
  battle_metadata jsonb,
  watch_time numeric,
  skip_rate numeric,
  final_score numeric,
  distribution_phase text,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    b.id,
    b.creator_id,
    b.creator_a_id,
    b.creator_b_id,
    b.title,
    b.votes,
    b.views,
    b.likes,
    b.shares,
    b.comments,
    b.gifts,
    b.coins_a,
    b.coins_b,
    b.winner_id,
    b.status,
    b.visibility,
    b.clip_length_seconds,
    b.battle_metadata,
    b.watch_time,
    b.skip_rate,
    b.final_score,
    b.distribution_phase,
    b.created_at
  from public.battles as b
  where coalesce(b.visibility, 'public') = 'public'
    and coalesce(b.status, 'active') in ('active', 'live', 'ended')
    and coalesce(b.battle_metadata #>> '{contenderA,video}', '') <> ''
    and coalesce(b.battle_metadata #>> '{contenderB,video}', '') <> ''
    and (
      p_cursor_created_at is null
      or p_cursor_id is null
      or coalesce(b.final_score, 0) < coalesce(p_cursor_score, 0)
      or (
        coalesce(b.final_score, 0) = coalesce(p_cursor_score, 0)
        and b.created_at < p_cursor_created_at
      )
      or (
        coalesce(b.final_score, 0) = coalesce(p_cursor_score, 0)
        and b.created_at = p_cursor_created_at
        and b.id < p_cursor_id
      )
    )
  order by coalesce(b.final_score, 0) desc, b.created_at desc, b.id desc
  limit least(greatest(coalesce(p_limit, 24), 1), 51);
$$;

grant execute on function public.taly_get_public_battle_feed(integer, numeric, timestamptz, uuid)
  to anon, authenticated, service_role;

create or replace function public.taly_apply_gift_transfer(
  p_sender_user_id uuid,
  p_creator_user_id uuid,
  p_battle_id uuid,
  p_coins integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sender_row public.users;
  creator_row public.users;
  battle_row public.battles;
  gift_row public.gifts;
  transaction_row public.transactions;
  spend_coins integer := greatest(coalesce(p_coins, 0), 0);
  earnings_usd numeric := round((spend_coins * 0.0025)::numeric, 4);
  next_coins_a integer := 0;
  next_coins_b integer := 0;
begin
  if p_sender_user_id is null or p_creator_user_id is null or spend_coins <= 0 then
    raise exception 'A sender, creator, and positive coin amount are required.';
  end if;

  select * into sender_row from public.users where id = p_sender_user_id for update;
  if sender_row.id is null then
    raise exception 'Sender not found.';
  end if;

  if coalesce(sender_row.coins_balance, 0) < spend_coins then
    raise exception 'Insufficient coin balance.';
  end if;

  select * into creator_row from public.users where id = p_creator_user_id for update;
  if creator_row.id is null then
    raise exception 'Creator not found.';
  end if;

  update public.users
  set coins_balance = coalesce(coins_balance, 0) - spend_coins
  where id = p_sender_user_id
  returning * into sender_row;

  update public.users
  set
    earnings_locked = coalesce(earnings_locked, 0) + earnings_usd,
    total_coins_received = coalesce(total_coins_received, 0) + spend_coins
  where id = p_creator_user_id
  returning * into creator_row;

  insert into public.gifts (sender_id, receiver_id, coins, battle_id, created_at)
  values (p_sender_user_id, p_creator_user_id, spend_coins, p_battle_id, now())
  returning * into gift_row;

  if p_battle_id is not null then
    select * into battle_row from public.battles where id = p_battle_id for update;

    if battle_row.id is not null then
      next_coins_a := coalesce(battle_row.coins_a, 0) +
        case when battle_row.creator_a_id = p_creator_user_id then spend_coins else 0 end;
      next_coins_b := coalesce(battle_row.coins_b, 0) +
        case when battle_row.creator_b_id = p_creator_user_id then spend_coins else 0 end;

      update public.battles
      set
        coins_a = next_coins_a,
        coins_b = next_coins_b,
        gifts = next_coins_a + next_coins_b
      where id = p_battle_id
      returning * into battle_row;
    end if;
  end if;

  insert into public.transactions (user_id, type, coins, amount_usd, status, created_at)
  values (p_creator_user_id, 'gift', spend_coins, earnings_usd, 'locked', now())
  returning * into transaction_row;

  return jsonb_build_object(
    'sender', to_jsonb(sender_row),
    'creator', to_jsonb(creator_row),
    'gift', to_jsonb(gift_row),
    'battle', case when battle_row.id is null then null else to_jsonb(battle_row) end,
    'transaction', to_jsonb(transaction_row)
  );
end;
$$;

revoke execute on function public.taly_apply_gift_transfer(uuid, uuid, uuid, integer)
  from PUBLIC, anon, authenticated;
grant execute on function public.taly_apply_gift_transfer(uuid, uuid, uuid, integer)
  to service_role;

do $$
begin
  begin
    alter publication supabase_realtime add table public.battles;
  exception
    when duplicate_object then null;
    when invalid_object_definition then null;
  end;

  begin
    alter publication supabase_realtime add table public.gifts;
  exception
    when duplicate_object then null;
    when invalid_object_definition then null;
  end;
end $$;

commit;
