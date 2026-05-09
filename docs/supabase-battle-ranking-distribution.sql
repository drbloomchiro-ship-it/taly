alter table battles add column if not exists views integer default 0;
alter table battles add column if not exists likes integer default 0;
alter table battles add column if not exists shares integer default 0;
alter table battles add column if not exists comments integer default 0;
alter table battles add column if not exists watch_time numeric default 0;
alter table battles add column if not exists skip_rate numeric default 0;
alter table battles add column if not exists final_score numeric default 0;
alter table battles add column if not exists distribution_phase text default 'test';

create or replace function taly_compute_battle_final_score(
  battle_votes integer,
  battle_likes integer,
  battle_shares integer,
  battle_comments integer,
  battle_watch_time numeric,
  battle_skip_rate numeric,
  battle_created_at timestamp with time zone,
  battle_status text,
  battle_visibility text,
  is_new_creator boolean
)
returns table (
  base_score numeric,
  time_boost numeric,
  battle_boost numeric,
  new_user_boost numeric,
  penalties numeric,
  final_score numeric,
  distribution_phase text
)
language sql
as $$
  with score_parts as (
    select
      (
        (coalesce(battle_votes, 0) * 3) +
        (coalesce(battle_likes, 0) * 2) +
        (coalesce(battle_shares, 0) * 4) +
        (coalesce(battle_comments, 0) * 2) +
        (coalesce(battle_watch_time, 0) * 0.5)
      )::numeric as base_score,
      (100 / (greatest(extract(epoch from (now() - coalesce(battle_created_at, now()))) / 3600, 0) + 2))::numeric as time_boost,
      (
        case
          when lower(coalesce(battle_visibility, 'public')) = 'private' then 0
          when lower(coalesce(battle_status, 'active')) in ('closed', 'archived', 'resolved') then 0
          else 30
        end
      )::numeric as battle_boost,
      (case when is_new_creator then 50 else 0 end)::numeric as new_user_boost,
      (case when coalesce(battle_skip_rate, 0) > 80 then 50 else 0 end)::numeric as penalties
  ),
  scored as (
    select
      base_score,
      time_boost,
      battle_boost,
      new_user_boost,
      penalties,
      (base_score + time_boost + battle_boost + new_user_boost - penalties)::numeric as final_score
    from score_parts
  )
  select
    base_score,
    time_boost,
    battle_boost,
    new_user_boost,
    penalties,
    final_score,
    case
      when coalesce(battle_votes, 0) < 100 and coalesce(battle_likes, 0) + coalesce(battle_shares, 0) + coalesce(battle_comments, 0) < 100 then 'test'
      when final_score >= 1200 then 'viral'
      when final_score >= 300 then 'boost'
      else 'test'
    end as distribution_phase
  from scored;
$$;

create or replace function taly_refresh_battle_distribution_fields()
returns trigger
language plpgsql
as $$
declare
  score_row record;
begin
  select *
  into score_row
  from taly_compute_battle_final_score(
    new.votes,
    new.likes,
    new.shares,
    new.comments,
    new.watch_time,
    new.skip_rate,
    new.created_at,
    coalesce(new.status, 'active'),
    coalesce(new.visibility, 'public'),
    coalesce(new.creator_upload_sequence, 0) <= 1
  );

  new.final_score := coalesce(score_row.final_score, 0);
  new.distribution_phase := coalesce(score_row.distribution_phase, 'test');

  return new;
end;
$$;

drop trigger if exists taly_battle_distribution_fields on battles;

create trigger taly_battle_distribution_fields
before insert or update of votes, likes, shares, comments, watch_time, skip_rate, created_at, status, visibility
on battles
for each row
execute function taly_refresh_battle_distribution_fields();

create or replace view battle_distribution_feed as
select
  battles.*,
  battles.final_score as "finalScore"
from battles
order by battles.final_score desc;
