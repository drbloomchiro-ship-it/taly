-- TALY bug reporting and diagnostic-data system.
-- Run in Supabase SQL Editor before enabling the production endpoint.

create extension if not exists pgcrypto;

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid null,
  contact_email text null,
  route text null,
  issue_summary text not null,
  expected_action text null,
  steps_to_reproduce text null,
  diagnostics jsonb null,
  screenshot_url text null,
  status text not null default 'new' check (status in ('new', 'investigating', 'fixed', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  source text not null default 'web',
  app_version text null,
  user_agent text null,
  notes text null
);

create index if not exists idx_bug_reports_created_at on public.bug_reports (created_at desc);
create index if not exists idx_bug_reports_status_created_at on public.bug_reports (status, created_at desc);
create index if not exists idx_bug_reports_user_id on public.bug_reports (user_id) where user_id is not null;

alter table public.bug_reports enable row level security;

create or replace function public.taly_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and coalesce(p.is_admin, false) = true
  )
  or exists (
    select 1
    from public.users u
    where u.id = auth.uid()
      and coalesce(u.is_admin, false) = true
  );
$$;

drop policy if exists "users can create bug reports" on public.bug_reports;
create policy "users can create bug reports"
on public.bug_reports
for insert
to anon, authenticated
with check (true);

drop policy if exists "admins can read bug reports" on public.bug_reports;
create policy "admins can read bug reports"
on public.bug_reports
for select
to authenticated
using (public.taly_is_admin());

drop policy if exists "admins can update bug reports" on public.bug_reports;
create policy "admins can update bug reports"
on public.bug_reports
for update
to authenticated
using (public.taly_is_admin())
with check (public.taly_is_admin());

drop policy if exists "admins can delete bug reports" on public.bug_reports;
create policy "admins can delete bug reports"
on public.bug_reports
for delete
to authenticated
using (public.taly_is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bug-report-screenshots',
  'bug-report-screenshots',
  false,
  3145728,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Screenshot objects are private. The server service role uploads them and
-- creates short-lived signed links for internal review only.
