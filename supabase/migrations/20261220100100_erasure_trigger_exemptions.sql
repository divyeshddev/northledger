-- Workspace erasure (D-151): the append-only, freeze and write-identity triggers must not block workflow.erase_workspace, and
-- nothing else. Rather than editing every trigger function, every row-level trigger on public.* and ledger.* that fires on DELETE is
-- recreated with a WHEN clause:
--
--   NOT (current_setting('nl.erasure_workspace', true) IS NOT DISTINCT FROM OLD.workspace_id::text AND current_user = 'postgres')
--
-- A row is exempt only when the transaction-local setting names the row's OWN workspace and the code runs as postgres (the owner
-- of the SECURITY DEFINER eraser). An API user, nl_workflow or nl_definer who sets the setting stays blocked (current_user), and
-- so does a row of any other workspace (id mismatch). The audit_row AFTER DELETE triggers are exempted too, so erasing does not
-- write one audit row per deleted row; the eraser writes one summary row instead.
--
-- A trigger on INSERT or UPDATE and DELETE cannot use OLD in WHEN for INSERT, so it is split: the original keeps its name and loses
-- DELETE, and "<name>_del" is created for DELETE alone. Triggers on UPDATE and/or DELETE only are recreated in place (same name,
-- same events), so the catalog checks of their event bits still hold. A pgTAP test (117) fails when a later migration adds a delete
-- trigger without the clause.

-- Creating a trigger needs EXECUTE on its function, which sits with the function owners (nl_workflow, nl_definer). The migration role
-- joins both for the duration of this file only.
grant nl_workflow, nl_definer to current_user;

-- Each trigger function's owner lends EXECUTE to the migration role for the duration of this file (set role to the owner, grant,
-- reset). Recreating a trigger needs EXECUTE on its function; nobody else gets it, and it is taken back at the end.
create function pg_temp.lend_trigger_functions(p_grant boolean) returns void language plpgsql as $f$
declare r record;
begin
  for r in
    select distinct g.tgfoid::regprocedure::text as fn, pg_catalog.pg_get_userbyid(p.proowner) as owner_name
      from pg_catalog.pg_trigger g
      join pg_catalog.pg_class c on c.oid = g.tgrelid
      join pg_catalog.pg_proc p on p.oid = g.tgfoid
     where not g.tgisinternal and g.tgparentid = 0 and (g.tgtype & 1) = 1 and (g.tgtype & 8) = 8
       and c.relnamespace::regnamespace::text in ('public', 'ledger')
       and pg_catalog.pg_get_userbyid(p.proowner) <> current_user
  loop
    execute pg_catalog.format('set local role %I', r.owner_name);
    execute pg_catalog.format(case when p_grant then 'grant execute on function %s to %I' else 'revoke execute on function %s from %I' end,
                              r.fn, 'postgres');
    execute 'reset role';
  end loop;
end $f$;
select pg_temp.lend_trigger_functions(true);

do $$
declare
  r record; m text[]; v_events text[]; v_rest text[]; v_col text; v_when text; v_old_when text; v_exec text; v_cond text;
  v_has_insert boolean; v_name text; v_kind text; v_timing text; v_attrs text;
begin
  for r in
    select g.oid, g.tgname, g.tgrelid, g.tgrelid::regclass::text as rel, pg_catalog.pg_get_triggerdef(g.oid) as def
      from pg_catalog.pg_trigger g
      join pg_catalog.pg_class c on c.oid = g.tgrelid
     where not g.tgisinternal and g.tgparentid = 0
       and (g.tgtype & 1) = 1 and (g.tgtype & 8) = 8
       and c.relnamespace::regnamespace::text in ('public', 'ledger')
     order by g.tgrelid::regclass::text, g.tgname
  loop
    if exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = r.tgrelid and a.attname = 'workspace_id' and not a.attisdropped) then
      v_col := 'workspace_id';
    elsif r.rel = 'workspaces' or r.rel = 'public.workspaces' then
      v_col := 'id';
    elsif exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = r.tgrelid and a.attname = 'corporation_id' and not a.attisdropped) then
      raise exception 'trigger % on % has a DELETE event and a corporation_id but no workspace_id', r.tgname, r.rel;
    else
      continue;   -- a user-owned table (for example device_tokens): it belongs to no workspace and erasure never touches it
    end if;
    v_cond := pg_catalog.format(
      'NOT (pg_catalog.current_setting(''nl.erasure_workspace'', true) IS NOT DISTINCT FROM OLD.%I::text AND current_user = ''postgres'')', v_col);

    m := regexp_match(r.def, '^CREATE (CONSTRAINT )?TRIGGER (\S+) (BEFORE|AFTER) (.+?) ON ');
    v_kind := case when m[1] is null then 'trigger' else 'constraint trigger' end;
    v_timing := m[3];
    v_events := string_to_array(m[4], ' OR ');
    v_attrs := coalesce((regexp_match(r.def, ' ON \S+ (.*?)FOR EACH ROW'))[1], '');
    v_has_insert := exists (select 1 from unnest(v_events) e where e = 'INSERT');
    v_rest := array(select e from unnest(v_events) e where e <> 'DELETE');
    m := regexp_match(r.def, ' FOR EACH ROW(.*)$');
    v_exec := m[1];
    v_old_when := (regexp_match(v_exec, '^ WHEN \((.*)\) EXECUTE '))[1];
    if v_old_when is not null then
      if v_has_insert then raise exception 'trigger % on % has INSERT and its own WHEN; split it by hand', r.tgname, r.rel; end if;
      v_exec := substr(v_exec, strpos(v_exec, ' EXECUTE '));
      v_when := '((' || v_old_when || ') AND ' || v_cond || ')';
    else
      v_when := v_cond;
    end if;
    v_exec := trim(v_exec);
    execute pg_catalog.format('drop trigger %I on %s', r.tgname, r.rel);
    if not v_has_insert then
      execute pg_catalog.format('create %s %I %s %s on %s %sfor each row when (%s) %s',
        v_kind, r.tgname, v_timing, array_to_string(v_events, ' OR '), r.rel, v_attrs, v_when, v_exec);
    else
      v_name := r.tgname || '_del';
      execute pg_catalog.format('create %s %I %s %s on %s %sfor each row %s',
        v_kind, r.tgname, v_timing, array_to_string(v_rest, ' OR '), r.rel, v_attrs, v_exec);
      execute pg_catalog.format('create %s %I %s DELETE on %s %sfor each row when (%s) %s',
        v_kind, v_name, v_timing, r.rel, v_attrs, v_cond, v_exec);
    end if;
  end loop;
end $$;

select pg_temp.lend_trigger_functions(false);

revoke nl_workflow, nl_definer from current_user;
