-- Focused fix for Supabase Security Advisor:
-- "Public Bucket Allows Listing" on storage.battle-videos.
--
-- The battle-videos bucket can remain public for direct public object URLs.
-- This removes storage.objects SELECT policies that allow bucket-wide listing.

begin;

drop policy if exists "TALY battle videos are publicly readable" on storage.objects;
drop policy if exists "Battle videos are publicly viewable" on storage.objects;

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd in ('SELECT', 'ALL')
      and coalesce(qual, '') ilike '%bucket_id%'
      and coalesce(qual, '') ilike '%battle-videos%'
      and coalesce(qual, '') not ilike '%auth.uid()%'
      and coalesce(qual, '') not ilike '%storage.foldername%'
      and coalesce(qual, '') not ilike '%owner_id%'
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end;
$$;

commit;

-- This should return no broad anonymous SELECT/ALL policies for battle-videos.
select
  policyname,
  cmd,
  roles,
  qual
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and cmd in ('SELECT', 'ALL')
  and coalesce(qual, '') ilike '%battle-videos%';
