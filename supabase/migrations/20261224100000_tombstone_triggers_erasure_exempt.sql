-- D-151 (workspace erasure) says every DELETE row trigger on public.* and ledger.* is exempt while workflow.erase_workspace runs
-- for the row's own workspace. The tombstone triggers added in 20261223100000 missed that rule: erasing a workspace would have
-- written fresh ops.sync_deletions rows for the corporations being erased, possibly after the eraser had already emptied that table.
-- Recreate the four triggers with the same WHEN clause the exemption migration uses. The three older tombstone triggers were
-- already covered by that migration.

create temp table _lent_roles (rolname text primary key);
do $$
begin
  if not pg_catalog.pg_has_role(current_user, 'nl_definer', 'member') then
    execute pg_catalog.format('grant nl_definer to %I', current_user);
    insert into _lent_roles values ('nl_definer');
  end if;
end $$;
-- Creating a trigger needs EXECUTE on its function: the owner lends it to the migration role for this file only.
set local role nl_definer;
grant execute on function private.record_row_deletion() to postgres;
reset role;

do $$
declare t text;
begin
  foreach t in array array['clients', 'contracts', 'documents', 'mileage_logs'] loop
    execute pg_catalog.format('drop trigger %I on public.%I', t || '_record_deletion', t);
    execute pg_catalog.format(
      'create trigger %I after delete on public.%I for each row when (NOT (pg_catalog.current_setting(''nl.erasure_workspace'', true) IS NOT DISTINCT FROM OLD.workspace_id::text AND current_user = ''postgres'')) execute function private.record_row_deletion()',
      t || '_record_deletion', t);
  end loop;
end $$;

set local role nl_definer;
revoke execute on function private.record_row_deletion() from postgres;
reset role;
do $$
declare v text;
begin
  for v in select rolname from _lent_roles loop
    execute pg_catalog.format('revoke %I from %I', v, current_user);
  end loop;
end $$;
drop table _lent_roles;
