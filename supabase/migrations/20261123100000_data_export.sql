-- Phase 7 / privacy operations: full data export of one corporation (spec Part 36; "read access and export remain available" when a
-- subscription lapses, BILLING.md).
--
-- Completeness is structural, not a hand-kept list: the exportable tables are computed at call time from ref.table_classes (every
-- table of class tenant_business, workflow_only or draftable that carries a corporation_id), so a table added by a later migration
-- is exported automatically, and a pgTAP test pins that nothing is skipped. Numeric columns leave as exact decimal TEXT (never a
-- JSON number), so no figure is rounded or truncated on the way out.
--
--   workflow.export_manifest  lists the tables with their row counts, and writes one audit record ("corporation.exported").
--   workflow.export_rows      one page of one table. The table name must be in the manifest list (no free text reaches SQL).
-- Both re-verify the actor in SQL: capability export.create on that corporation, which is not a write capability, so a lapsed
-- (read-only) workspace can still export.

grant create on schema workflow, private to nl_workflow;

-- nl_workflow is deliberately narrow (FORCE RLS plus per-table grants). The export needs to READ every exportable table, so it gets
-- SELECT and one read-only policy named export_read on each of them (no insert, update or delete). nl_workflow is reachable only
-- through the service_role-only workflow.* functions, each of which re-checks the actor. A table added by a later migration that is
-- not given the same two statements shows up as a short count in pgTAP 116, which is the intended alarm.
grant usage on schema ref to nl_workflow;
grant select on ref.table_classes to nl_workflow;
create policy table_classes_workflow_read on ref.table_classes for select to nl_workflow using (true);
do $$
declare r record;
begin
  for r in
    select t.table_name as tn from ref.table_classes t
     where t.class in ('tenant_business', 'workflow_only', 'draftable')
       and exists (select 1 from pg_catalog.pg_attribute a
                    where a.attrelid = t.table_name::regclass and a.attname = 'corporation_id' and not a.attisdropped)
  loop
    execute format('grant usage on schema %I to nl_workflow', (select n.nspname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where c.oid = r.tn::regclass));
    execute format('grant select on %s to nl_workflow', r.tn::regclass);
    execute format('drop policy if exists export_read on %s', r.tn::regclass);
    execute format('create policy export_read on %s for select to nl_workflow using (true)', r.tn::regclass);
  end loop;
end $$;

create function private.export_tables(p_corporation uuid) returns table (table_name text, row_count bigint)
language plpgsql security definer set search_path = '' as $$
declare r record; v_n bigint;
begin
  for r in
    select t.table_name as tn
      from ref.table_classes t
     where t.class in ('tenant_business', 'workflow_only', 'draftable')
       and exists (select 1 from pg_catalog.pg_attribute a
                    where a.attrelid = t.table_name::regclass and a.attname = 'corporation_id' and not a.attisdropped)
     order by t.table_name
  loop
    execute pg_catalog.format('select count(*) from %s where corporation_id = $1', r.tn::regclass) into v_n using p_corporation;
    table_name := r.tn; row_count := v_n;
    return next;
  end loop;
end $$;

create function workflow.export_manifest(p_actor_user_id uuid, p_corporation_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_tables jsonb;
begin
  v_ws := private.read_gate(p_actor_user_id, p_corporation_id, 'export.create');
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('table', e.table_name, 'rows', e.row_count)
                  order by e.table_name), '[]'::jsonb)
    into v_tables from private.export_tables(p_corporation_id) e;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'corporation.exported', 'corporation',
    p_corporation_id::text, null, null, pg_catalog.jsonb_build_object('tables', pg_catalog.jsonb_array_length(v_tables)));
  return pg_catalog.jsonb_build_object('corporation_id', p_corporation_id, 'generated_at', now(), 'tables', v_tables);
end $$;

-- One page of rows in primary-key order. Offset paging is exact for a quiet corporation; a row posted during a long export can
-- shift a page boundary, which the export documentation states (the ledger is append-only, so nothing is lost or changed).
create function workflow.export_rows(p_actor_user_id uuid, p_corporation_id uuid, p_table text, p_offset integer, p_limit integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cols text; v_order text; v_rows jsonb; v_reg regclass;
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'export.create');
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'Choose an offset of at least 0 and a page of 1 to 1000 rows.' using errcode = '22023';
  end if;
  if not exists (select 1 from private.export_tables(p_corporation_id) e where e.table_name = p_table) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  v_reg := p_table::regclass;
  select pg_catalog.string_agg(case when a.atttypid = 'numeric'::regtype
                                    then pg_catalog.format('%I::text as %I', a.attname, a.attname)
                                    else pg_catalog.format('%I', a.attname) end, ', ' order by a.attnum)
    into v_cols from pg_catalog.pg_attribute a where a.attrelid = v_reg and a.attnum > 0 and not a.attisdropped;
  select pg_catalog.string_agg(pg_catalog.format('%I', a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum))
    into v_order from pg_catalog.pg_index i
    join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey::int2[])
   where i.indrelid = v_reg and i.indisprimary;
  execute pg_catalog.format(
    'select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(s)), ''[]''::jsonb) from (select %s from %s where corporation_id = $1 order by %s offset $2 limit $3) s',
    v_cols, v_reg, coalesce(v_order, '1')) into v_rows using p_corporation_id, p_offset, p_limit;
  return v_rows;
end $$;

grant execute on function workflow.export_manifest(uuid, uuid), workflow.export_rows(uuid, uuid, text, integer, integer) to service_role;
alter function workflow.export_manifest(uuid, uuid) owner to nl_workflow;
alter function workflow.export_rows(uuid, uuid, text, integer, integer) owner to nl_workflow;
alter function private.export_tables(uuid) owner to nl_workflow;
revoke create on schema workflow, private from nl_workflow;
