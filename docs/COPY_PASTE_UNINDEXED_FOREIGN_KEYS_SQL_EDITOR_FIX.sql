-- TALY Supabase unindexed-foreign-key linter fix for the Supabase SQL Editor.
--
-- This recreates missing public-schema FK covering indexes after unused-index
-- cleanup. It is transaction-safe for the SQL Editor and returns zero rows when
-- every public FK has a valid covering index.

set lock_timeout = '10s';
set statement_timeout = '15min';

create temporary table taly_created_fk_indexes (
  schema_name text not null,
  table_name text not null,
  index_name text not null,
  column_names text[] not null,
  primary key (schema_name, index_name)
) on commit drop;

do $$
declare
  fk_row record;
  base_index_name text;
  candidate_index_name text;
  suffix integer;
  quoted_columns text;
  index_predicate text;
begin
  perform set_config('enable_seqscan', 'off', true);

  for fk_row in
    with foreign_keys as (
      select
        c.oid as constraint_oid,
        ns.nspname as schema_name,
        tbl.relname as table_name,
        c.conname as constraint_name,
        c.conrelid as table_oid,
        c.conkey as key_attnums,
        array_agg(att.attname order by key_cols.ordinality) as column_names
      from pg_constraint c
      join pg_class tbl
        on tbl.oid = c.conrelid
      join pg_namespace ns
        on ns.oid = tbl.relnamespace
      join unnest(c.conkey) with ordinality as key_cols(attnum, ordinality)
        on true
      join pg_attribute att
        on att.attrelid = c.conrelid
       and att.attnum = key_cols.attnum
      where c.contype = 'f'
        and ns.nspname = 'public'
        and tbl.relkind in ('r', 'p')
      group by
        c.oid,
        ns.nspname,
        tbl.relname,
        c.conname,
        c.conrelid,
        c.conkey
    )
    select *
    from foreign_keys candidate_fk
    where not exists (
      select 1
      from pg_index idx
      where idx.indrelid = candidate_fk.table_oid
        and idx.indisvalid
        and idx.indisready
        and idx.indpred is null
        and (
          select array_agg(index_cols.attnum::smallint order by index_cols.ordinality)
          from unnest(idx.indkey::smallint[]) with ordinality as index_cols(attnum, ordinality)
          where index_cols.ordinality <= array_length(candidate_fk.key_attnums, 1)
        ) = candidate_fk.key_attnums
    )
    order by candidate_fk.schema_name, candidate_fk.table_name, candidate_fk.constraint_name
  loop
    base_index_name := left(
      fk_row.table_name || '_' || array_to_string(fk_row.column_names, '_') || '_idx',
      55
    );
    candidate_index_name := base_index_name;
    suffix := 0;

    while to_regclass(format('%I.%I', fk_row.schema_name, candidate_index_name)) is not null loop
      suffix := suffix + 1;
      candidate_index_name := left(base_index_name, 55) || '_' || suffix::text;
    end loop;

    select string_agg(format('%I', column_name), ', ')
    into quoted_columns
    from unnest(fk_row.column_names) as columns(column_name);

    execute format(
      'create index %I on %I.%I (%s)',
      candidate_index_name,
      fk_row.schema_name,
      fk_row.table_name,
      quoted_columns
    );

    insert into taly_created_fk_indexes(schema_name, table_name, index_name, column_names)
    values (fk_row.schema_name, fk_row.table_name, candidate_index_name, fk_row.column_names);

    select string_agg(format('%I is not null', column_name), ' and ')
    into index_predicate
    from unnest(fk_row.column_names) as columns(column_name);

    execute format(
      'select 1 from %I.%I where %s order by %s limit 1',
      fk_row.schema_name,
      fk_row.table_name,
      index_predicate,
      quoted_columns
    );
  end loop;

  if to_regprocedure('pg_catalog.pg_stat_force_next_flush()') is not null then
    perform pg_catalog.pg_stat_force_next_flush();
  end if;

  perform set_config('enable_seqscan', 'on', true);
end;
$$;

-- Verification for Supabase unindexed-foreign-key lint. This should return zero rows.
with foreign_keys as (
  select
    c.oid as constraint_oid,
    ns.nspname as schema_name,
    tbl.relname as table_name,
    c.conname as constraint_name,
    c.conrelid as table_oid,
    c.conkey as key_attnums,
    array_agg(att.attname order by key_cols.ordinality) as column_names
  from pg_constraint c
  join pg_class tbl
    on tbl.oid = c.conrelid
  join pg_namespace ns
    on ns.oid = tbl.relnamespace
  join unnest(c.conkey) with ordinality as key_cols(attnum, ordinality)
    on true
  join pg_attribute att
    on att.attrelid = c.conrelid
   and att.attnum = key_cols.attnum
  where c.contype = 'f'
    and ns.nspname = 'public'
    and tbl.relkind in ('r', 'p')
  group by
    c.oid,
    ns.nspname,
    tbl.relname,
    c.conname,
    c.conrelid,
    c.conkey
)
select
  schema_name,
  table_name,
  constraint_name,
  column_names
from foreign_keys fk
where not exists (
  select 1
  from pg_index idx
  where idx.indrelid = fk.table_oid
    and idx.indisvalid
    and idx.indisready
    and idx.indpred is null
    and (
      select array_agg(index_cols.attnum::smallint order by index_cols.ordinality)
      from unnest(idx.indkey::smallint[]) with ordinality as index_cols(attnum, ordinality)
      where index_cols.ordinality <= array_length(fk.key_attnums, 1)
    ) = fk.key_attnums
)
order by schema_name, table_name, constraint_name;
