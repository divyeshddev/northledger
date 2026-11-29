-- Phase 9b: tombstones for every other table a mobile client can sync and that can be hard-deleted: clients (an import revert
-- removes them), contracts, documents and mileage logs (trips).
alter table ops.sync_deletions drop constraint sync_deletions_table_name_check;
alter table ops.sync_deletions add constraint sync_deletions_table_name_check
  check (table_name in ('invoices', 'expenses', 'time_entries', 'clients', 'contracts', 'documents', 'mileage_logs'));

-- Same job as private.record_deletion(), as a second function: once nl_definer owns a function the migration role can neither
-- take it back nor create triggers on it, so the new triggers get a function of their own, created and handed over in the same
-- order as before (triggers first, then the owner changes).
grant create on schema private to nl_definer;
create function private.record_row_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into ops.sync_deletions (corporation_id, table_name, row_id) values (old.corporation_id, tg_table_name, old.id);
  return old;
end $$;
create trigger clients_record_deletion after delete on public.clients for each row execute function private.record_row_deletion();
create trigger contracts_record_deletion after delete on public.contracts for each row execute function private.record_row_deletion();
create trigger documents_record_deletion after delete on public.documents for each row execute function private.record_row_deletion();
create trigger mileage_logs_record_deletion after delete on public.mileage_logs for each row execute function private.record_row_deletion();
alter function private.record_row_deletion() owner to nl_definer;
revoke create on schema private from nl_definer;
