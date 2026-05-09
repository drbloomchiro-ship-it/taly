create table if not exists public.legal_document_versions (
  id text primary key,
  document_type text not null check (document_type in ('terms', 'privacy')),
  version text not null,
  content_hash text not null,
  effective_at timestamptz not null,
  archived_html_or_markdown text not null,
  published_url text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists legal_document_versions_document_version_idx
  on public.legal_document_versions (document_type, version);

create table if not exists public.terms_acceptances (
  id text primary key,
  user_id uuid null,
  email text null,
  accepted_at_utc timestamptz not null,
  ip_address text null,
  user_agent text null,
  session_id text null,
  context text not null,
  path text not null,
  terms_version text not null,
  terms_hash text not null,
  privacy_version text not null,
  privacy_hash text not null,
  checkbox_value boolean not null check (checkbox_value is true),
  checkbox_label_text text not null,
  esign_notice_text text not null,
  button_clicked text not null,
  button_label text not null,
  locale text null,
  platform text null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists terms_acceptances_user_id_idx
  on public.terms_acceptances (user_id, accepted_at_utc desc);

create index if not exists terms_acceptances_email_idx
  on public.terms_acceptances (lower(email), accepted_at_utc desc);

create index if not exists terms_acceptances_context_idx
  on public.terms_acceptances (context, accepted_at_utc desc);

create index if not exists terms_acceptances_terms_version_idx
  on public.terms_acceptances (terms_version, accepted_at_utc desc);

create index if not exists terms_acceptances_privacy_version_idx
  on public.terms_acceptances (privacy_version, accepted_at_utc desc);

create index if not exists terms_acceptances_path_idx
  on public.terms_acceptances (path, accepted_at_utc desc);

create or replace view public.legal_acceptance_audit_view as
select
  acceptance.id,
  acceptance.user_id,
  acceptance.email,
  acceptance.accepted_at_utc,
  acceptance.ip_address,
  acceptance.user_agent,
  acceptance.session_id,
  acceptance.context,
  acceptance.path,
  acceptance.terms_version,
  acceptance.terms_hash,
  acceptance.privacy_version,
  acceptance.privacy_hash,
  acceptance.button_clicked,
  acceptance.locale,
  acceptance.platform
from public.terms_acceptances as acceptance;
