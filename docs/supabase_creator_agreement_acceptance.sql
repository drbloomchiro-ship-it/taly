begin;

create extension if not exists pgcrypto;

create table if not exists public.creator_agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  email text,
  username text,
  display_name text,
  full_name text not null,
  agreement_version text not null,
  accepted_at_utc timestamptz not null default timezone('utc', now()),
  ip_address text,
  user_agent text,
  country text,
  session_id text,
  context text not null,
  path text not null,
  source_route text,
  checkbox_value boolean not null default true,
  button_clicked text not null,
  acceptance_event_name text,
  electronic_signature_method text,
  typed_name_present boolean not null default true,
  review_completed boolean not null default true,
  review_method text not null,
  locale text,
  platform text,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  constraint creator_agreement_acceptances_version_unique unique (user_id, agreement_version),
  constraint creator_agreement_acceptances_full_name_check check (char_length(trim(full_name)) > 1),
  constraint creator_agreement_acceptances_review_method_check check (review_method in ('scroll', 'view_full_agreement'))
);

alter table public.creator_agreement_acceptances
  add column if not exists username text,
  add column if not exists display_name text,
  add column if not exists source_route text,
  add column if not exists acceptance_event_name text,
  add column if not exists electronic_signature_method text,
  add column if not exists typed_name_present boolean not null default true,
  add column if not exists metadata_json jsonb not null default '{}'::jsonb;

create index if not exists creator_agreement_acceptances_user_id_idx
  on public.creator_agreement_acceptances (user_id, accepted_at_utc desc);

create index if not exists creator_agreement_acceptances_email_idx
  on public.creator_agreement_acceptances (email, accepted_at_utc desc);

create index if not exists creator_agreement_acceptances_username_idx
  on public.creator_agreement_acceptances (username, accepted_at_utc desc);

create index if not exists creator_agreement_acceptances_display_name_idx
  on public.creator_agreement_acceptances (display_name, accepted_at_utc desc);

create index if not exists creator_agreement_acceptances_country_idx
  on public.creator_agreement_acceptances (country, accepted_at_utc desc);

create table if not exists public.creator_agreement_audit_events (
  id uuid primary key default gen_random_uuid(),
  acceptance_id uuid not null references public.creator_agreement_acceptances(id) on delete restrict,
  event_type text not null,
  user_id uuid not null references auth.users(id) on delete restrict,
  agreement_version text not null,
  ip_address text,
  timestamp_utc timestamptz not null default timezone('utc', now())
);

create index if not exists creator_agreement_audit_events_acceptance_idx
  on public.creator_agreement_audit_events (acceptance_id, timestamp_utc desc);

create or replace function public.taly_prevent_creator_agreement_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'creator agreement records are immutable';
end;
$$;

drop trigger if exists creator_agreement_acceptances_no_update on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptances_no_update
before update on public.creator_agreement_acceptances
for each row
execute function public.taly_prevent_creator_agreement_mutation();

drop trigger if exists creator_agreement_acceptances_no_delete on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptances_no_delete
before delete on public.creator_agreement_acceptances
for each row
execute function public.taly_prevent_creator_agreement_mutation();

drop trigger if exists creator_agreement_audit_events_no_update on public.creator_agreement_audit_events;
create trigger creator_agreement_audit_events_no_update
before update on public.creator_agreement_audit_events
for each row
execute function public.taly_prevent_creator_agreement_mutation();

drop trigger if exists creator_agreement_audit_events_no_delete on public.creator_agreement_audit_events;
create trigger creator_agreement_audit_events_no_delete
before delete on public.creator_agreement_audit_events
for each row
execute function public.taly_prevent_creator_agreement_mutation();

create or replace function public.taly_log_creator_agreement_acceptance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.creator_agreement_audit_events (
    acceptance_id,
    event_type,
    user_id,
    agreement_version,
    ip_address,
    timestamp_utc
  )
  values (
    new.id,
    'creator_agreement_esigned',
    new.user_id,
    new.agreement_version,
    new.ip_address,
    new.accepted_at_utc
  );

  return new;
end;
$$;

drop trigger if exists creator_agreement_acceptance_audit_trigger on public.creator_agreement_acceptances;
create trigger creator_agreement_acceptance_audit_trigger
after insert on public.creator_agreement_acceptances
for each row
execute function public.taly_log_creator_agreement_acceptance();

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

revoke execute on function public.taly_log_creator_agreement_acceptance()
  from PUBLIC, anon, authenticated;
revoke execute on function public.taly_creator_agreement_admin_summary(text, text, timestamptz, timestamptz, text, boolean, boolean)
  from PUBLIC, anon, authenticated;
grant execute on function public.taly_creator_agreement_admin_summary(text, text, timestamptz, timestamptz, text, boolean, boolean)
  to service_role;

alter table public.creator_agreement_acceptances enable row level security;
alter table public.creator_agreement_audit_events enable row level security;

drop policy if exists "creator agreement service role insert" on public.creator_agreement_acceptances;
create policy "creator agreement service role insert"
on public.creator_agreement_acceptances
for insert
to service_role
with check (true);

drop policy if exists "creator agreement service role select" on public.creator_agreement_acceptances;
create policy "creator agreement service role select"
on public.creator_agreement_acceptances
for select
to service_role
using (true);

drop policy if exists "creator agreement user select own" on public.creator_agreement_acceptances;
create policy "creator agreement user select own"
on public.creator_agreement_acceptances
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "creator agreement audit service role select" on public.creator_agreement_audit_events;
create policy "creator agreement audit service role select"
on public.creator_agreement_audit_events
for select
to service_role
using (true);

commit;
