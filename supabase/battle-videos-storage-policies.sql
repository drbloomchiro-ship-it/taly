do $$
begin
  drop policy if exists "TALY battle videos are publicly readable" on storage.objects;
  drop policy if exists "Battle videos are publicly viewable" on storage.objects;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'TALY users upload their own battle videos'
  ) then
    create policy "TALY users upload their own battle videos"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'battle-videos'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'TALY users update their own battle videos'
  ) then
    create policy "TALY users update their own battle videos"
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = 'battle-videos'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'battle-videos'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'TALY users delete their own battle videos'
  ) then
    create policy "TALY users delete their own battle videos"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'battle-videos'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end
$$;
