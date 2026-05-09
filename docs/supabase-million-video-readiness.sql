-- TALY million-video readiness
-- Run after docs/supabase-scalability-hardening.sql on production Supabase.
--
-- This file is intentionally not wrapped in BEGIN/COMMIT because
-- CREATE INDEX CONCURRENTLY must run outside a transaction block.

alter table public.battles
  add column if not exists creator_a_id uuid references public.users(id) on delete set null,
  add column if not exists creator_b_id uuid references public.users(id) on delete set null,
  add column if not exists coins_a integer not null default 0,
  add column if not exists coins_b integer not null default 0,
  add column if not exists winner_id uuid references public.users(id) on delete set null,
  add column if not exists gifts integer not null default 0,
  add column if not exists status text not null default 'active',
  add column if not exists visibility text not null default 'public',
  add column if not exists clip_length_seconds integer default 0,
  add column if not exists battle_metadata jsonb default '{}'::jsonb,
  add column if not exists final_score numeric default 0,
  add column if not exists distribution_phase text default 'test';

create index concurrently if not exists battles_public_video_keyset_idx
  on public.battles ((coalesce(final_score, 0)) desc, created_at desc, id desc)
  where coalesce(visibility, 'public') = 'public'
    and coalesce(status, 'active') in ('active', 'live', 'ended')
    and coalesce(battle_metadata #>> '{contenderA,video}', '') <> ''
    and coalesce(battle_metadata #>> '{contenderB,video}', '') <> '';

create index concurrently if not exists battles_creator_keyset_idx
  on public.battles (creator_id, created_at desc, id desc);

create index concurrently if not exists battles_creator_a_keyset_idx
  on public.battles (creator_a_id, created_at desc, id desc);

create index concurrently if not exists battles_creator_b_keyset_idx
  on public.battles (creator_b_id, created_at desc, id desc);

create index concurrently if not exists comments_video_created_at_idx
  on public.comments (video_id, created_at desc);

create index concurrently if not exists battle_comments_battle_created_at_idx
  on public.battle_comments (battle_id, created_at desc);

create index concurrently if not exists likes_video_created_at_idx
  on public.likes (video_id, created_at desc);

create index concurrently if not exists saves_video_created_at_idx
  on public.saves (video_id, created_at desc);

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
