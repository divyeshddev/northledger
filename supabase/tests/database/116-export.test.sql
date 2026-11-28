-- Phase 7: full data export of one corporation. Completeness is checked against the catalog, not a hand-kept list; figures leave as
-- exact text; roles and tenants are enforced in SQL; the export is audited and still works when the workspace is read-only.
begin;
select no_plan();
select tests.build_world();
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('x1')::uuid, tests.corp('A1'), 'Chequing', 'chequing');
insert into public.clients (id, corporation_id, name) values (md5('c1')::uuid, tests.corp('A1'), 'Client One'), (md5('c2')::uuid, tests.corp('B1'), 'Other tenant client');
insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate)
  values (tests.corp('A1'), md5('c1')::uuid, 'C-1', 'Contract', 'hourly', 'time_hours', 150.50);

select tests.login_as_service();
create temp table man as select workflow.export_manifest(tests.u('alice'), tests.corp('A1')) as j;

select ok((select jsonb_array_length(j -> 'tables') > 20 from man), 'the manifest lists the corporation tables (computed from the catalog)');
select tests.logout();
select is((select count(*)::int from audit.audit_logs where action = 'corporation.exported' and corporation_id = tests.corp('A1')), 1, 'the export is audited once');
select tests.login_as_service();

select tests.logout();
-- completeness: every table the catalog classes as business data, with a corporation_id, is in the manifest, with the real row count
create temp table expected as
  select t.table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %s where corporation_id = %L', t.table_name::regclass, tests.corp('A1')), false, true, '')))[1]::text::bigint as n
    from ref.table_classes t
   where t.class in ('tenant_business', 'workflow_only', 'draftable')
     and exists (select 1 from pg_attribute a where a.attrelid = t.table_name::regclass and a.attname = 'corporation_id' and not a.attisdropped);
select is((select count(*)::int from expected), (select jsonb_array_length(j -> 'tables') from man), 'the manifest has exactly the catalog tables');
select is_empty($$select e.table_name from expected e
  where not exists (select 1 from man m, jsonb_array_elements(m.j -> 'tables') x where x ->> 'table' = e.table_name and (x ->> 'rows')::bigint = e.n)$$,
  'every table appears with its true row count (a workflow role that cannot see a table would show as a short count)');

select tests.login_as_service();
-- the rows themselves, for the tables that have data here
create temp table page as select workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.clients', 0, 100) as j;
select is((select jsonb_array_length(j) from page), 1, 'a page returns this corporation''s rows only (never another tenant''s)');
select is((select j -> 0 ->> 'name' from page), 'Client One', 'with the real values');
select is((select jsonb_typeof(workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.bank_accounts', 0, 10) -> 0 -> 'id')), 'string', 'ids are strings');
select is(workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.clients', 5, 100), '[]'::jsonb, 'a page past the end is empty');

-- numeric columns leave as exact decimal text, never as JSON numbers
select is((select jsonb_typeof(workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.contracts', 0, 10) -> 0 -> 'hourly_rate')), 'string', 'a numeric column is text');
select is((select workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.contracts', 0, 10) -> 0 ->> 'hourly_rate'), '150.50', 'with its exact scale');

-- refusals
select throws_ok($$select workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.workspaces', 0, 10)$$, 'P0002', null, 'a table outside the list is refused (no free text reaches SQL)');
select throws_ok($$select workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.clients; drop table public.clients', 0, 10)$$, null, null, 'an injected table name is refused');
select throws_ok($$select workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.clients', -1, 10)$$, '22023', null, 'a negative offset is refused');
select throws_ok($$select workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.clients', 0, 5000)$$, '22023', null, 'an oversize page is refused');
select throws_ok($$select workflow.export_manifest(tests.u('bob'), tests.corp('A1'))$$, 'P0002', null, 'another tenant''s owner cannot export this corporation');
select throws_ok($$select workflow.export_manifest(tests.u('erin'), tests.corp('A1'))$$, 'P0002', null, 'a viewer cannot export (export.create)');
select throws_ok($$select workflow.export_rows(tests.u('bob'), tests.corp('A1'), 'public.clients', 0, 10)$$, 'P0002', null, 'nor read a page');
select lives_ok($$select workflow.export_manifest(tests.u('frank'), tests.corp('A1'))$$, 'an accountant may export');

-- a lapsed (read-only) workspace can still export
select tests.logout();
update public.workspace_entitlements set mode = 'lapsed' where workspace_id = tests.ws('A');
select tests.login_as_service();
select lives_ok($$select workflow.export_manifest(tests.u('alice'), tests.corp('A1'))$$, 'a lapsed workspace can still export');
select is(jsonb_array_length(workflow.export_rows(tests.u('alice'), tests.corp('A1'), 'public.clients', 0, 100)), 1, 'and read its pages');

-- only the service key may call the functions
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok($$select workflow.export_manifest(tests.u('alice'), tests.corp('A1'))$$, '42501', null, 'a signed-in user cannot call the export functions directly');
-- coverage guard: every table the export treats as business data must keep nl_workflow SELECT and the export_read policy. Grants are
-- computed once when migration 20261216100000 runs, so a table added by a later migration fails here until it gets the same two statements.
select tests.logout();
select is_empty($$
  select t.table_name from ref.table_classes t
   where t.class in ('tenant_business', 'workflow_only', 'draftable')
     and exists (select 1 from pg_attribute a where a.attrelid = t.table_name::regclass and a.attname = 'corporation_id' and not a.attisdropped)
     and (not has_table_privilege('nl_workflow', t.table_name::regclass, 'select')
       or not exists (select 1 from pg_policy p where p.polrelid = t.table_name::regclass and p.polname = 'export_read'))
$$, 'every exportable table has nl_workflow SELECT and the export_read policy (add both to the migration that creates a new table)');
select * from finish();
rollback;
