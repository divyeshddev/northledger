-- Phase 9b: tombstones for every other table a mobile client can sync and that can be hard-deleted: clients (an import revert
-- removes them), contracts, documents and mileage logs (trips). Same trigger function as invoices, expenses and time entries.
alter table ops.sync_deletions drop constraint sync_deletions_table_name_check;
alter table ops.sync_deletions add constraint sync_deletions_table_name_check
  check (table_name in ('invoices', 'expenses', 'time_entries', 'clients', 'contracts', 'documents', 'mileage_logs'));

-- Creating a trigger needs EXECUTE on its function, which the migration role lost when nl_definer took ownership. Hand the
-- function back for the length of this migration, then return it.
alter function private.record_deletion() owner to current_user;
create trigger clients_record_deletion after delete on public.clients for each row execute function private.record_deletion();
create trigger contracts_record_deletion after delete on public.contracts for each row execute function private.record_deletion();
create trigger documents_record_deletion after delete on public.documents for each row execute function private.record_deletion();
create trigger mileage_logs_record_deletion after delete on public.mileage_logs for each row execute function private.record_deletion();
alter function private.record_deletion() owner to nl_definer;
