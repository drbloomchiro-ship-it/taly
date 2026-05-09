-- TALY Supabase Security Advisor 0028/0029 fix.
-- Removes anon/authenticated EXECUTE access from exposed SECURITY DEFINER
-- functions while keeping server-only RPCs available to service_role.

begin;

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

notify pgrst, 'reload schema';

commit;

-- This should return zero rows after the fix. Any returned row still has a
-- SECURITY DEFINER function executable by a client-facing role.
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
