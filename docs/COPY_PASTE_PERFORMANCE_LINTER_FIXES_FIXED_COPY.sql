-- TALY performance linter fix-up for Supabase.
-- Safe to run more than once against mixed legacy/live schemas.

rollback;
begin;

create temporary table taly_policy_snapshot on commit drop as
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and permissive = 'PERMISSIVE';

do $$
declare
  table_name text;
  action_name text;
  pol record;
  using_clauses text[];
  check_clauses text[];
  role_condition text;
  using_expr text;
  check_expr text;
  pol_count integer;
  needs_rewrite boolean;
  merged_policy_name text;
begin
  for table_name in
    select distinct tablename
    from taly_policy_snapshot
    order by tablename
  loop
    foreach action_name in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE']
    loop
      select
        count(*),
        bool_or(
          cmd = 'ALL'
          or coalesce(qual, '') ~ '(auth\.(uid|role|jwt|email)\(|current_setting\()'
          or coalesce(with_check, '') ~ '(auth\.(uid|role|jwt|email)\(|current_setting\()'
        )
      into pol_count, needs_rewrite
      from taly_policy_snapshot
      where tablename = table_name
        and (cmd = action_name or cmd = 'ALL');

      if pol_count = 0 then
        continue;
      end if;

      if coalesce(needs_rewrite, false) = false and pol_count = 1 then
        continue;
      end if;

      using_clauses := '{}'::text[];
      check_clauses := '{}'::text[];

      for pol in
        select *
        from taly_policy_snapshot
        where tablename = table_name
          and (cmd = action_name or cmd = 'ALL')
        order by policyname
      loop
        if pol.roles is null
          or array_length(pol.roles, 1) is null
          or 'public' = any (pol.roles) then
          role_condition := 'true';
        else
          select string_agg(format('current_user = %L', role_name), ' or ')
          into role_condition
          from unnest(pol.roles) as roles(role_name);
          role_condition := coalesce('(' || role_condition || ')', 'false');
        end if;

        using_expr := coalesce(pol.qual, 'true');
        check_expr := coalesce(pol.with_check, pol.qual, 'true');

        using_expr := regexp_replace(using_expr, '\(\s*select\s+auth\.uid\(\)\s*\)', '__taly_auth_uid__', 'gi');
        using_expr := regexp_replace(using_expr, '\(\s*select\s+auth\.role\(\)\s*\)', '__taly_auth_role__', 'gi');
        using_expr := regexp_replace(using_expr, '\(\s*select\s+auth\.jwt\(\)\s*\)', '__taly_auth_jwt__', 'gi');
        using_expr := regexp_replace(using_expr, '\(\s*select\s+auth\.email\(\)\s*\)', '__taly_auth_email__', 'gi');
        using_expr := regexp_replace(using_expr, '\(\s*select\s+current_setting\(([^()]*)\)\s*\)', '__taly_current_setting__(\1)', 'gi');
        using_expr := regexp_replace(using_expr, 'auth\.uid\(\)', '(select auth.uid())', 'g');
        using_expr := regexp_replace(using_expr, 'auth\.role\(\)', '(select auth.role())', 'g');
        using_expr := regexp_replace(using_expr, 'auth\.jwt\(\)', '(select auth.jwt())', 'g');
        using_expr := regexp_replace(using_expr, 'auth\.email\(\)', '(select auth.email())', 'g');
        using_expr := regexp_replace(using_expr, 'current_setting\(([^()]*)\)', '(select current_setting(\1))', 'g');
        using_expr := replace(using_expr, '__taly_auth_uid__', '(select auth.uid())');
        using_expr := replace(using_expr, '__taly_auth_role__', '(select auth.role())');
        using_expr := replace(using_expr, '__taly_auth_jwt__', '(select auth.jwt())');
        using_expr := replace(using_expr, '__taly_auth_email__', '(select auth.email())');
        using_expr := regexp_replace(using_expr, '__taly_current_setting__\(([^()]*)\)', '(select current_setting(\1))', 'g');

        check_expr := regexp_replace(check_expr, '\(\s*select\s+auth\.uid\(\)\s*\)', '__taly_auth_uid__', 'gi');
        check_expr := regexp_replace(check_expr, '\(\s*select\s+auth\.role\(\)\s*\)', '__taly_auth_role__', 'gi');
        check_expr := regexp_replace(check_expr, '\(\s*select\s+auth\.jwt\(\)\s*\)', '__taly_auth_jwt__', 'gi');
        check_expr := regexp_replace(check_expr, '\(\s*select\s+auth\.email\(\)\s*\)', '__taly_auth_email__', 'gi');
        check_expr := regexp_replace(check_expr, '\(\s*select\s+current_setting\(([^()]*)\)\s*\)', '__taly_current_setting__(\1)', 'gi');
        check_expr := regexp_replace(check_expr, 'auth\.uid\(\)', '(select auth.uid())', 'g');
        check_expr := regexp_replace(check_expr, 'auth\.role\(\)', '(select auth.role())', 'g');
        check_expr := regexp_replace(check_expr, 'auth\.jwt\(\)', '(select auth.jwt())', 'g');
        check_expr := regexp_replace(check_expr, 'auth\.email\(\)', '(select auth.email())', 'g');
        check_expr := regexp_replace(check_expr, 'current_setting\(([^()]*)\)', '(select current_setting(\1))', 'g');
        check_expr := replace(check_expr, '__taly_auth_uid__', '(select auth.uid())');
        check_expr := replace(check_expr, '__taly_auth_role__', '(select auth.role())');
        check_expr := replace(check_expr, '__taly_auth_jwt__', '(select auth.jwt())');
        check_expr := replace(check_expr, '__taly_auth_email__', '(select auth.email())');
        check_expr := regexp_replace(check_expr, '__taly_current_setting__\(([^()]*)\)', '(select current_setting(\1))', 'g');

        if action_name in ('SELECT', 'UPDATE', 'DELETE') then
          using_clauses := array_append(
            using_clauses,
            format('((%s) and (%s))', role_condition, using_expr)
          );
        end if;

        if action_name in ('INSERT', 'UPDATE') then
          check_clauses := array_append(
            check_clauses,
            format('((%s) and (%s))', role_condition, check_expr)
          );
        end if;
      end loop;

      for pol in
        select distinct policyname
        from taly_policy_snapshot
        where tablename = table_name
          and (cmd = action_name or cmd = 'ALL')
      loop
        execute format(
          'drop policy if exists %I on public.%I',
          pol.policyname,
          table_name
        );
      end loop;

      merged_policy_name := format('taly_perf_%s_%s', table_name, lower(action_name));
      execute format(
        'drop policy if exists %I on public.%I',
        merged_policy_name,
        table_name
      );

      if action_name = 'SELECT' then
        execute format(
          'create policy %I on public.%I for select using (%s)',
          merged_policy_name,
          table_name,
          array_to_string(using_clauses, ' or ')
        );
      elsif action_name = 'INSERT' then
        execute format(
          'create policy %I on public.%I for insert with check (%s)',
          merged_policy_name,
          table_name,
          array_to_string(check_clauses, ' or ')
        );
      elsif action_name = 'UPDATE' then
        execute format(
          'create policy %I on public.%I for update using (%s) with check (%s)',
          merged_policy_name,
          table_name,
          array_to_string(using_clauses, ' or '),
          array_to_string(check_clauses, ' or ')
        );
      elsif action_name = 'DELETE' then
        execute format(
          'create policy %I on public.%I for delete using (%s)',
          merged_policy_name,
          table_name,
          array_to_string(using_clauses, ' or ')
        );
      end if;
    end loop;
  end loop;
end;
$$;

do $$
declare
  duplicate_policy record;
begin
  for duplicate_policy in
    select p.tablename as table_name, p.policyname as old_policy_name
    from pg_policies p
    where p.schemaname = 'public'
      and p.permissive = 'PERMISSIVE'
      and p.policyname not like 'taly\_perf\_%' escape '\'
      and p.cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
      and exists (
        select 1
        from pg_policies merged
        where merged.schemaname = p.schemaname
          and merged.tablename = p.tablename
          and merged.permissive = 'PERMISSIVE'
          and merged.cmd = p.cmd
          and merged.roles && p.roles
          and merged.policyname = format('taly_perf_%s_%s', p.tablename, lower(p.cmd))
      )
    union
    select p.tablename as table_name, p.policyname as old_policy_name
    from pg_policies p
    where p.schemaname = 'public'
      and p.permissive = 'PERMISSIVE'
      and p.policyname not like 'taly\_perf\_%' escape '\'
      and p.cmd = 'ALL'
      and exists (
      select 1
      from unnest(array['select', 'insert', 'update', 'delete']) as actions(action_name)
      join pg_policies merged
        on merged.schemaname = p.schemaname
       and merged.tablename = p.tablename
       and merged.permissive = 'PERMISSIVE'
       and lower(merged.cmd) = actions.action_name
       and merged.roles && p.roles
       and merged.policyname = format('taly_perf_%s_%s', p.tablename, actions.action_name)
      )
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      duplicate_policy.old_policy_name,
      duplicate_policy.table_name
    );
  end loop;
end;
$$;

do $$
declare
  idx record;
begin
  for idx in
    select *
    from (
      values
        ('account_deletion_requests', 'account_deletion_requests_user_id_idx', 'user_id', array['user_id']::text[]),
        ('account_strikes', 'account_strikes_entry_id_idx', 'entry_id', array['entry_id']::text[]),
        ('account_strikes', 'account_strikes_issued_by_idx', 'issued_by', array['issued_by']::text[]),
        ('ad_clicks', 'ad_clicks_campaign_id_idx', 'campaign_id', array['campaign_id']::text[]),
        ('ad_clicks', 'ad_clicks_creative_id_idx', 'creative_id', array['creative_id']::text[]),
        ('ad_clicks', 'ad_clicks_user_id_idx', 'user_id', array['user_id']::text[]),
        ('ad_creatives', 'ad_creatives_campaign_id_idx', 'campaign_id', array['campaign_id']::text[]),
        ('ad_disclosure_records', 'ad_disclosure_records_user_id_idx', 'user_id', array['user_id']::text[]),
        ('ad_impressions', 'ad_impressions_campaign_id_idx', 'campaign_id', array['campaign_id']::text[]),
        ('ad_impressions', 'ad_impressions_creative_id_idx', 'creative_id', array['creative_id']::text[]),
        ('ad_impressions', 'ad_impressions_user_id_idx', 'user_id', array['user_id']::text[]),
        ('battles', 'battles_winner_id_idx', 'winner_id', array['winner_id']::text[]),
        ('blocks', 'blocks_blocked_id_idx', 'blocked_id', array['blocked_id']::text[]),
        ('comments', 'comments_author_id_idx', 'author_id', array['author_id']::text[]),
        ('content_appeals', 'content_appeals_appellant_id_idx', 'appellant_id', array['appellant_id']::text[]),
        ('creator_agreement_audit_events', 'creator_agreement_audit_events_user_id_idx', 'user_id', array['user_id']::text[]),
        ('creator_earnings_ledger', 'creator_earnings_ledger_creator_id_idx', 'creator_id', array['creator_id']::text[]),
        ('creator_gifts', 'creator_gifts_creator_id_idx', 'creator_id', array['creator_id']::text[]),
        ('creator_gifts', 'creator_gifts_entry_id_idx', 'entry_id', array['entry_id']::text[]),
        ('creator_gifts', 'creator_gifts_sender_id_idx', 'sender_id', array['sender_id']::text[]),
        ('entries', 'entries_removed_by_idx', 'removed_by', array['removed_by']::text[]),
        ('entry_assets', 'entry_assets_entry_id_idx', 'entry_id', array['entry_id']::text[]),
        ('entry_comments', 'entry_comments_user_id_idx', 'user_id', array['user_id']::text[]),
        ('entry_shares', 'entry_shares_user_id_idx', 'user_id', array['user_id']::text[]),
        ('follows', 'follows_following_id_idx', 'following_id', array['following_id']::text[]),
        ('gift_transactions', 'gift_transactions_battle_id_idx', 'battle_id', array['battle_id']::text[]),
        ('ip_reports', 'ip_reports_reporter_id_idx', 'reporter_id', array['reporter_id']::text[]),
        ('leaderboard_events', 'leaderboard_events_competition_id_idx', 'competition_id', array['competition_id']::text[]),
        ('leaderboard_events', 'leaderboard_events_entry_id_idx', 'entry_id', array['entry_id']::text[]),
        ('leaderboard_events', 'leaderboard_events_profile_id_idx', 'profile_id', array['profile_id']::text[]),
        ('matchups', 'matchups_entry_a_id_idx', 'entry_a_id', array['entry_a_id']::text[]),
        ('matchups', 'matchups_entry_b_id_idx', 'entry_b_id', array['entry_b_id']::text[]),
        ('matchups', 'matchups_winner_entry_id_idx', 'winner_entry_id', array['winner_entry_id']::text[]),
        ('notifications', 'notifications_entry_id_idx', 'entry_id', array['entry_id']::text[]),
        ('reports', 'reports_reporter_id_idx', 'reporter_id', array['reporter_id']::text[]),
        ('subscriptions', 'subscriptions_user_id_idx', 'user_id', array['user_id']::text[]),
        ('videos', 'videos_creator_id_idx', 'creator_id', array['creator_id']::text[]),
        ('votes', 'votes_voter_id_idx', 'voter_id', array['voter_id']::text[])
    ) as v(table_name, index_name, index_expr, required_columns)
  loop
    if exists (
      select 1
      from information_schema.tables
      where table_schema = 'public'
        and table_name = idx.table_name
    ) and not exists (
      select 1
      from unnest(idx.required_columns) as required_columns(required_column)
      where not exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = idx.table_name
          and column_name = required_column
      )
    ) then
      execute format(
        'create index if not exists %I on public.%I (%s)',
        idx.index_name,
        idx.table_name,
        idx.index_expr
      );
    end if;
  end loop;
end;
$$;

do $$
declare
  competition_memberships_competition_idx_oid oid := to_regclass('public.competition_memberships_competition_idx');
  idx_competition_memberships_competition_oid oid := to_regclass('public.idx_competition_memberships_competition');
  competition_memberships_user_idx_oid oid := to_regclass('public.competition_memberships_user_idx');
  idx_competition_memberships_user_oid oid := to_regclass('public.idx_competition_memberships_user');
  users_referral_code_idx_oid oid := to_regclass('public.users_referral_code_idx');
  users_referral_code_key_oid oid := to_regclass('public.users_referral_code_key');
begin
  if competition_memberships_competition_idx_oid is not null
    and idx_competition_memberships_competition_oid is not null then
    execute 'drop index if exists public.idx_competition_memberships_competition';
  end if;

  if competition_memberships_user_idx_oid is not null
    and idx_competition_memberships_user_oid is not null then
    execute 'drop index if exists public.idx_competition_memberships_user';
  end if;

  if users_referral_code_idx_oid is not null
    and users_referral_code_key_oid is not null
    and not exists (
      select 1
      from pg_constraint
      where conindid = users_referral_code_idx_oid
    ) then
    execute 'drop index if exists public.users_referral_code_idx';
  end if;
end;
$$;

-- Follow-up linter cleanup for unused indexes and Auth connection allocation:
-- docs/COPY_PASTE_UNUSED_INDEX_AND_AUTH_LINTER_FIXES.sql

commit;
