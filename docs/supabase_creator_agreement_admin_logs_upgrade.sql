begin;

alter table if exists public.creator_agreement_acceptances
  add column if not exists username text,
  add column if not exists display_name text,
  add column if not exists source_route text,
  add column if not exists acceptance_event_name text,
  add column if not exists electronic_signature_method text,
  add column if not exists typed_name_present boolean not null default true,
  add column if not exists metadata_json jsonb not null default '{}'::jsonb;

create index if not exists creator_agreement_acceptances_username_idx
  on public.creator_agreement_acceptances (username, accepted_at_utc desc);

create index if not exists creator_agreement_acceptances_display_name_idx
  on public.creator_agreement_acceptances (display_name, accepted_at_utc desc);

create index if not exists creator_agreement_acceptances_country_idx
  on public.creator_agreement_acceptances (country, accepted_at_utc desc);

update public.creator_agreement_acceptances as acceptance
set
  username = coalesce(acceptance.username, profile.username),
  display_name = coalesce(acceptance.display_name, profile.display_name),
  source_route = coalesce(nullif(acceptance.source_route, ''), acceptance.path),
  acceptance_event_name = coalesce(nullif(acceptance.acceptance_event_name, ''), 'creator_agreement_esigned'),
  electronic_signature_method = coalesce(nullif(acceptance.electronic_signature_method, ''), 'typed_name_clickwrap'),
  typed_name_present = coalesce(acceptance.typed_name_present, char_length(trim(coalesce(acceptance.full_name, ''))) > 1),
  metadata_json = coalesce(acceptance.metadata_json, '{}'::jsonb)
    || jsonb_build_object(
      'source_route', coalesce(nullif(acceptance.source_route, ''), acceptance.path),
      'typed_name_present', coalesce(acceptance.typed_name_present, char_length(trim(coalesce(acceptance.full_name, ''))) > 1),
      'username_snapshot', coalesce(acceptance.username, profile.username),
      'display_name_snapshot', coalesce(acceptance.display_name, profile.display_name)
    )
from public.users as profile
where profile.id = acceptance.user_id
  and (
    acceptance.username is null
    or acceptance.display_name is null
    or acceptance.source_route is null
    or acceptance.acceptance_event_name is null
    or acceptance.electronic_signature_method is null
    or acceptance.metadata_json is null
  );

update public.creator_agreement_acceptances
set
  source_route = coalesce(nullif(source_route, ''), path),
  acceptance_event_name = coalesce(nullif(acceptance_event_name, ''), 'creator_agreement_esigned'),
  electronic_signature_method = coalesce(nullif(electronic_signature_method, ''), 'typed_name_clickwrap'),
  typed_name_present = coalesce(typed_name_present, char_length(trim(coalesce(full_name, ''))) > 1),
  metadata_json = coalesce(metadata_json, '{}'::jsonb)
    || jsonb_build_object(
      'source_route', coalesce(nullif(source_route, ''), path),
      'typed_name_present', coalesce(typed_name_present, char_length(trim(coalesce(full_name, ''))) > 1)
    )
where source_route is null
   or acceptance_event_name is null
   or electronic_signature_method is null
   or metadata_json is null;

create or replace function public.taly_creator_agreement_admin_summary(
  search_text text default null,
  agreement_version_filter text default null,
  accepted_from_filter timestamptz default null,
  accepted_to_filter timestamptz default null,
  country_filter text default null,
  typed_name_present_filter boolean default null,
  consent_checkbox_filter boolean default null
)
returns table (
  total_acceptances bigint,
  unique_creators bigint,
  latest_agreement_version text,
  acceptances_last_7_days bigint
)
language sql
security definer
set search_path = public
as $$
  with filtered as (
    select *
    from public.creator_agreement_acceptances
    where (
      search_text is null
      or search_text = ''
      or user_id::text = search_text
      or coalesce(username, '') ilike '%' || search_text || '%'
      or coalesce(display_name, '') ilike '%' || search_text || '%'
      or coalesce(full_name, '') ilike '%' || search_text || '%'
    )
      and (agreement_version_filter is null or agreement_version = agreement_version_filter)
      and (accepted_from_filter is null or accepted_at_utc >= accepted_from_filter)
      and (accepted_to_filter is null or accepted_at_utc <= accepted_to_filter)
      and (country_filter is null or country = country_filter)
      and (typed_name_present_filter is null or typed_name_present = typed_name_present_filter)
      and (consent_checkbox_filter is null or checkbox_value = consent_checkbox_filter)
  )
  select
    count(*)::bigint as total_acceptances,
    count(distinct user_id)::bigint as unique_creators,
    coalesce(
      (select agreement_version from filtered order by accepted_at_utc desc nulls last limit 1),
      'creator-agreement-v1'
    ) as latest_agreement_version,
    count(*) filter (
      where accepted_at_utc >= timezone('utc', now()) - interval '7 days'
    )::bigint as acceptances_last_7_days
  from filtered;
$$;

revoke execute on function public.taly_creator_agreement_admin_summary(text, text, timestamptz, timestamptz, text, boolean, boolean)
  from PUBLIC, anon, authenticated;
grant execute on function public.taly_creator_agreement_admin_summary(text, text, timestamptz, timestamptz, text, boolean, boolean)
  to service_role;

commit;
