-- Phase 9: delete tombstones for sync: recorded on delete, scoped to the corporation, readable only with corporation access.
begin;
select no_plan();
select tests.build_world();

select is((select count(*)::int from pg_trigger where tgname in ('invoices_record_deletion', 'expenses_record_deletion', 'time_entries_record_deletion') and not tgisinternal), 3,
  'invoices, expenses and time entries record their deletes');

-- a real delete: a time entry
insert into public.clients (id, corporation_id, name) values (md5('c1')::uuid, tests.corp('A1'), 'Acme');
insert into public.contracts (id, corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate, status)
  values (md5('k1')::uuid, tests.corp('A1'), md5('c1')::uuid, 'C-0001', 'Hourly work', 'hourly', 'time_hours', 150, 'active');
insert into public.time_entries (id, corporation_id, contract_id, entry_date, quantity, unit, is_billable)
  values (md5('te1')::uuid, tests.corp('A1'), md5('k1')::uuid, '2026-11-02', 2, 'hours', true);
select is(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items', '[]'::jsonb, 'nothing deleted yet');
delete from public.time_entries where id = md5('te1')::uuid;
select is(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items'->0->>'id', md5('te1')::uuid::text, 'the deleted time entry is recorded');
select is(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items'->0->>'table', 'time_entries', 'with its table name');
select is(jsonb_array_length(workflow.sync_deletions(tests.u('bob'), tests.corp('B1'), null)->'items'), 0, 'another corporation does not see it');
delete from ops.sync_deletions;

-- the other synced tables record their deletes too
select is((select count(*)::int from pg_trigger where tgname in ('clients_record_deletion', 'contracts_record_deletion', 'documents_record_deletion', 'mileage_logs_record_deletion') and not tgisinternal), 4,
  'clients, contracts, documents and mileage logs record their deletes');
delete from public.contracts where id = md5('k1')::uuid;
delete from public.clients where id = md5('c1')::uuid;
select is((select array_agg(x->>'table' order by x->>'table') from jsonb_array_elements(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items') x),
  array['clients', 'contracts'], 'a contract and a client delete are both recorded');
delete from ops.sync_deletions;

select throws_ok($$select workflow.sync_deletions(tests.u('bob'), tests.corp('A1'), null)$$, 'P0002', null, 'a user without access to the corporation gets not found');
select throws_ok($$select workflow.sync_deletions(null, tests.corp('A1'), null)$$, 'P0002', null, 'no actor is not found');

insert into ops.sync_deletions (corporation_id, table_name, row_id, deleted_at) values
  (tests.corp('A1'), 'invoices', md5('i1')::uuid, now() - interval '2 days'),
  (tests.corp('A1'), 'time_entries', md5('t1')::uuid, now() - interval '1 hour'),
  (tests.corp('B1'), 'expenses', md5('e1')::uuid, now() - interval '1 hour');
select is(jsonb_array_length(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items'), 2, 'both of A1''s deletions are listed, not B1''s');
select is(jsonb_array_length(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), now() - interval '1 day')->'items'), 1, 'since filters');
select is(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items'->0->>'table', 'invoices', 'oldest first');

select tests.login_as(tests.u('alice'));
select throws_ok($$select * from ops.sync_deletions$$, '42501', null, 'a signed-in user cannot read the table directly');
select tests.logout();
select * from finish();
rollback;
