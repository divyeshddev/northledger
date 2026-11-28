-- Phase 7: client CSV import as one reversible batch. All-or-nothing, duplicates skipped (never merged), roles and tenants enforced in SQL,
-- an undo removes only what the batch created and keeps clients that now have something attached.
begin;
select no_plan();
select tests.build_world();
insert into public.clients (id, corporation_id, name) values (md5('old')::uuid, tests.corp('A1'), 'Existing Client');

select tests.login_as_service();
create temp table res as select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'clients.csv', jsonb_build_array(
  jsonb_build_object('name', 'Acme Ltd', 'email', 'ap@acme.example', 'payment_terms_days', 45, 'province_for_tax', 'ON'),
  jsonb_build_object('name', 'existing client'),
  jsonb_build_object('name', 'Newco'),
  jsonb_build_object('name', ' NEWCO '))) as j;

select tests.logout();
select is((select (j ->> 'imported')::int from res), 2, 'two new clients were imported');
select is((select (j ->> 'skipped_duplicates')::int from res), 2, 'an existing name and a repeat inside the file were skipped');
select is((select count(*)::int from public.clients where corporation_id = tests.corp('A1')), 3, 'no duplicate client was created');
select is((select payment_terms_days::int from public.clients where name = 'Acme Ltd'), 45, 'the mapped value is stored');
select is((select payment_terms_days::int from public.clients where name = 'Newco'), 30, 'an unmapped field takes the table default');
select is((select count(*)::int from public.clients where import_batch_id = (select (j ->> 'batch_id')::uuid from res)), 2, 'imported clients are tagged with their batch');
select is((select import_batch_id from public.clients where id = md5('old')::uuid), null, 'a client that was already there is untouched');
select is((select count(*)::int from audit.audit_logs where action = 'client_import.created' and corporation_id = tests.corp('A1')), 1, 'the import is audited');

-- all or nothing: one bad row stops the whole file
select tests.login_as_service();
select throws_ok($$select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'bad.csv', jsonb_build_array(
  jsonb_build_object('name', 'Good Row'), jsonb_build_object('name', 'Bad Row', 'email', 'not-an-email')))$$, '22023', null, 'a row that breaks a rule stops the import');
select throws_ok($$select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'x.csv', jsonb_build_array(jsonb_build_object('name', 'A', 'is_non_resident', true)))$$, '22023', null, 'a column the import does not know is refused');
select throws_ok($$select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'x.csv', jsonb_build_array(jsonb_build_object('name', 'Existing Client')))$$, '22023', null, 'a file of only existing names imports nothing');
select throws_ok($$select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'x.csv', '[]'::jsonb)$$, '22023', null, 'an empty list is refused');
select tests.logout();
select is((select count(*)::int from public.clients where corporation_id = tests.corp('A1')), 3, 'nothing from the failed files was written');
select is((select count(*)::int from public.import_batches where corporation_id = tests.corp('A1')), 1, 'and no batch record was left behind');

-- roles and tenants
select tests.login_as_service();
select throws_ok($$select workflow.import_clients(tests.u('bob'), tests.corp('A1'), 'x.csv', jsonb_build_array(jsonb_build_object('name', 'Z')))$$, 'P0002', null, 'another tenant''s owner cannot import here');
select throws_ok($$select workflow.import_clients(tests.u('erin'), tests.corp('A1'), 'x.csv', jsonb_build_array(jsonb_build_object('name', 'Z')))$$, '42501', null, 'a viewer cannot import');
select throws_ok(format($$select workflow.revert_import(%L, %L, %L)$$, tests.u('bob'), tests.corp('A1'), (select (j ->> 'batch_id')::uuid from res)), 'P0002', null, 'another tenant cannot undo it');
select throws_ok(format($$select workflow.revert_import(%L, %L, %L)$$, tests.u('erin'), tests.corp('A1'), (select (j ->> 'batch_id')::uuid from res)), '42501', null, 'a viewer cannot undo it');

-- an undo removes what the batch made, but keeps a client that has a contract now
select tests.logout();
insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate)
  values (tests.corp('A1'), (select id from public.clients where name = 'Acme Ltd'), 'C-1', 'Work', 'hourly', 'time_hours', 100);
select tests.login_as_service();
create temp table undo as select workflow.revert_import(tests.u('alice'), tests.corp('A1'), (select (j ->> 'batch_id')::uuid from res)) as j;
select tests.logout();
select is((select (j ->> 'removed')::int from undo), 1, 'the unused imported client was removed');
select is((select (j ->> 'kept')::int from undo), 1, 'the client with a contract stayed');
select is((select count(*)::int from public.clients where corporation_id = tests.corp('A1')), 2, 'the pre-existing client and the kept one remain');
select is((select status from public.import_batches where id = (select (j ->> 'batch_id')::uuid from res)), 'reverted', 'the batch is marked undone');
select tests.login_as_service();
select throws_ok(format($$select workflow.revert_import(%L, %L, %L)$$, tests.u('alice'), tests.corp('A1'), (select (j ->> 'batch_id')::uuid from res)), '22023', null, 'an import cannot be undone twice');

-- a read-only (lapsed) workspace cannot import
select tests.logout();
update public.workspace_entitlements set mode = 'lapsed' where workspace_id = tests.ws('A');
select tests.login_as_service();
select throws_ok($$select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'x.csv', jsonb_build_array(jsonb_build_object('name', 'Late')))$$, '42501', null, 'a lapsed workspace is read-only for imports');

-- visibility and direct calls
select tests.logout();
select tests.login_as(tests.u('alice'));
select is((select count(*)::int from public.import_batches), 1, 'a member sees their corporation''s batches');
select throws_ok($$select workflow.import_clients(tests.u('alice'), tests.corp('A1'), 'x.csv', jsonb_build_array(jsonb_build_object('name', 'Z')))$$, '42501', null, 'a signed-in user cannot call the import functions directly');
select throws_ok($$insert into public.clients (corporation_id, name, import_batch_id) values (tests.corp('A1'), 'Sneaky', gen_random_uuid())$$, '42501', null, 'a user cannot set import_batch_id themselves');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.import_batches), 0, 'another tenant sees none of them');
select * from finish();
rollback;
