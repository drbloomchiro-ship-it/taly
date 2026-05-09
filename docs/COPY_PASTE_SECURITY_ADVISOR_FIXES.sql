-- TALY production fix-up for Supabase Security Advisor findings.
-- Safe to run more than once against the mixed legacy/live database.

begin;

create schema if not exists extensions;

do $$
begin
  if exists (
    select 1
    from pg_available_extensions
    where name = 'citext'
  ) and not exists (
    select 1
    from pg_extension
    where extname = 'citext'
  ) then
    execute 'create extension if not exists citext with schema extensions';
  elsif exists (
    select 1
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'citext'
      and n.nspname = 'public'
  ) then
    execute 'alter extension citext set schema extensions';
  end if;
exception
  when undefined_file then
    null;
end;
$$;

do $$
declare
  view_name text;
begin
  foreach view_name in array array[
    'battle_distribution_feed',
    'profile_leaderboard',
    'legal_acceptance_audit_view',
    'leaderboard'
  ]
  loop
    if exists (
      select 1
      from pg_views
      where schemaname = 'public'
        and viewname = view_name
    ) then
      execute format(
        'alter view public.%I set (security_invoker = true)',
        view_name
      );
    end if;
  end loop;
end;
$$;

do $$
declare
  func record;
begin
  for func in
    select
      n.nspname as schema_name,
      p.proname,
      pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'set_updated_at',
        'taly_handle_new_user',
        'taly_handle_new_user_app_state',
        'taly_compute_battle_final_score',
        'taly_refresh_battle_distribution_fields',
        'taly_prevent_creator_agreement_mutation',
        'taly_log_creator_agreement_acceptance',
        'taly_creator_agreement_admin_summary',
        'prevent_creator_payout_audit_log_mutation',
        'taly_cast_battle_vote',
        'taly_apply_gift_transfer'
      ])
  loop
    execute format(
      'alter function %I.%I(%s) set search_path = public, auth, extensions',
      func.schema_name,
      func.proname,
      func.identity_args
    );
  end loop;
end;
$$;

-- Security Advisor 0028/0029:
-- SECURITY DEFINER functions in the exposed public schema must not be
-- executable by anon/authenticated roles via /rest/v1/rpc.
do $$
declare
  func record;
begin
  for func in
    select
      n.nspname as schema_name,
      p.proname,
      pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.proname = any (array[
        'active_community_strike_count',
        'can_read_competition',
        'cleanup_block_relationships',
        'is_action_restricted',
        'is_admin',
        'is_currently_suspended',
        'notify_comment',
        'notify_entry_visibility_change',
        'notify_follow',
        'notify_reaction',
        'rls_auto_enable',
        'taly_apply_gift_transfer',
        'taly_cast_battle_vote',
        'taly_creator_agreement_admin_summary',
        'taly_handle_new_user',
        'taly_handle_new_user_app_state',
        'taly_log_creator_agreement_acceptance'
      ])
  loop
    execute format(
      'revoke execute on function %I.%I(%s) from PUBLIC',
      func.schema_name,
      func.proname,
      func.identity_args
    );

    execute format(
      'revoke execute on function %I.%I(%s) from anon',
      func.schema_name,
      func.proname,
      func.identity_args
    );

    execute format(
      'revoke execute on function %I.%I(%s) from authenticated',
      func.schema_name,
      func.proname,
      func.identity_args
    );
  end loop;
end;
$$;

-- Keep server-side RPCs available only to the service role used by API routes.
do $$
declare
  func record;
begin
  if to_regrole('service_role') is null then
    return;
  end if;

  for func in
    select
      n.nspname as schema_name,
      p.proname,
      pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'taly_apply_gift_transfer',
        'taly_cast_battle_vote',
        'taly_creator_agreement_admin_summary'
      ])
  loop
    execute format(
      'grant execute on function %I.%I(%s) to service_role',
      func.schema_name,
      func.proname,
      func.identity_args
    );
  end loop;
end;
$$;

-- Public storage buckets do not need a storage.objects SELECT policy.
-- Leaving a broad SELECT policy in place enables bucket-wide listing.
do $$
declare
  pol record;
begin
  drop policy if exists "TALY battle videos are publicly readable" on storage.objects;
  drop policy if exists "Battle videos are publicly viewable" on storage.objects;

  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd in ('SELECT', 'ALL')
      and coalesce(qual, '') ilike '%bucket_id%'
      and (
        coalesce(qual, '') ilike '%battle-videos%'
        or coalesce(qual, '') ilike '%entries%'
        or coalesce(qual, '') ilike '%profile-media%'
        or coalesce(qual, '') ilike '%thumbnails%'
        or coalesce(qual, '') ilike '%videos%'
      )
      and coalesce(qual, '') not ilike '%auth.uid()%'
      and coalesce(qual, '') not ilike '%storage.foldername%'
      and coalesce(qual, '') not ilike '%owner_id%'
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end;
$$;

-- Some admin/server tables currently have RLS enabled but no explicit policy.
-- Add an explicit deny policy so client access stays blocked and the advisor clears.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'ad_campaigns',
    'ad_clicks',
    'ad_creatives',
    'ad_impressions',
    'creator_agreement_acceptances',
    'creator_agreement_audit_events',
    'creator_earnings_ledger',
    'creator_gifts',
    'legal_document_versions',
    'payments',
    'shop_products',
    'terms_acceptances',
    'virtual_coin_packages'
  ]
  loop
    if exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = table_name
        and c.relkind = 'r'
        and c.relrowsecurity
    ) and not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = table_name
    ) then
      execute format(
        'create policy %I on public.%I for all to authenticated, anon using (false) with check (false)',
        table_name || '_no_client_access',
        table_name
      );
    end if;
  end loop;
end;
$$;

-- Remove legacy always-true policies on entries/votes if they exist.
do $$
declare
  pol record;
begin
  for pol in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('entries', 'votes')
      and (
        regexp_replace(coalesce(qual, ''), '\s+', '', 'g') ~ '^\(*true\)*$'
        or regexp_replace(coalesce(with_check, ''), '\s+', '', 'g') ~ '^\(*true\)*$'
      )
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      pol.policyname,
      pol.tablename
    );
  end loop;
end;
$$;

-- Recreate the legacy competition policies if that schema is present.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'entries'
      and column_name = 'creator_id'
  ) and exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'entries'
      and column_name = 'competition_id'
  ) and exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'entries'
      and column_name = 'status'
  ) and exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'competitions'
  ) then
    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'entries'
        and policyname = 'public can read approved or live entries'
    ) then
      execute $policy$
        create policy "public can read approved or live entries"
        on public.entries
        for select
        using (
          status in ('approved', 'live', 'eliminated', 'winner')
          or creator_id = auth.uid()
          or exists (
            select 1
            from public.competitions c
            where c.id = competition_id
              and c.owner_id = auth.uid()
          )
        )
      $policy$;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'entries'
        and policyname = 'creators can submit their own entries'
    ) then
      execute $policy$
        create policy "creators can submit their own entries"
        on public.entries
        for insert
        with check (auth.uid() = creator_id)
      $policy$;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'entries'
        and policyname = 'creators can edit own draftish entries'
    ) then
      execute $policy$
        create policy "creators can edit own draftish entries"
        on public.entries
        for update
        using (auth.uid() = creator_id)
        with check (auth.uid() = creator_id)
      $policy$;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'entries'
        and policyname = 'competition owners can moderate entries'
    ) then
      execute $policy$
        create policy "competition owners can moderate entries"
        on public.entries
        for update
        using (
          exists (
            select 1
            from public.competitions c
            where c.id = competition_id
              and c.owner_id = auth.uid()
          )
        )
        with check (
          exists (
            select 1
            from public.competitions c
            where c.id = competition_id
              and c.owner_id = auth.uid()
          )
        )
      $policy$;
    end if;
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'votes'
      and column_name = 'voter_id'
  ) and exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'votes'
      and column_name = 'matchup_id'
  ) and exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'votes'
      and column_name = 'competition_id'
  ) and exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'matchups'
  ) and exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'competitions'
  ) then
    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'votes'
        and policyname = 'users can read own votes'
    ) then
      execute $policy$
        create policy "users can read own votes"
        on public.votes
        for select
        using (voter_id = auth.uid())
      $policy$;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'votes'
        and policyname = 'authenticated users can cast votes'
    ) then
      execute $policy$
        create policy "authenticated users can cast votes"
        on public.votes
        for insert
        with check (
          auth.uid() = voter_id
          and exists (
            select 1
            from public.matchups m
            join public.competitions c on c.id = m.competition_id
            where m.id = matchup_id
              and m.competition_id = competition_id
              and m.status = 'live'
              and c.status = 'live'
          )
        )
      $policy$;
    end if;
  end if;
end;
$$;

commit;

-- Security Advisor 0028/0029 verification. This should return zero rows.
select
  p.proname as name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and p.proname = any (array[
    'active_community_strike_count',
    'can_read_competition',
    'cleanup_block_relationships',
    'is_action_restricted',
    'is_admin',
    'is_currently_suspended',
    'notify_comment',
    'notify_entry_visibility_change',
    'notify_follow',
    'notify_reaction',
    'rls_auto_enable',
    'taly_apply_gift_transfer',
    'taly_cast_battle_vote',
    'taly_creator_agreement_admin_summary',
    'taly_handle_new_user',
    'taly_handle_new_user_app_state',
    'taly_log_creator_agreement_acceptance'
  ])
  and (
    has_function_privilege('anon', p.oid, 'EXECUTE')
    or has_function_privilege('authenticated', p.oid, 'EXECUTE')
  )
order by p.proname, pg_get_function_identity_arguments(p.oid);
