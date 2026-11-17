-- Phase 6: the reporting read layer. Read-only; roles and tenants enforced in SQL; the balances tie to the ledger.
begin;
select no_plan();
select tests.build_world();
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.cat(p_name text) returns uuid language sql security definer as $$ select id from public.expense_categories where corporation_id = tests.corp('A1') and name = p_name $$;
create function pg_temp.row_of(p_doc jsonb, p_name text) returns jsonb language sql as $$ select r from jsonb_array_elements(p_doc) r where r ->> 'name' = p_name $$;
grant execute on function pg_temp.d(integer), pg_temp.cat(text), pg_temp.row_of(jsonb, text) to public;

insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing');

select tests.login_as_service();
create temp table e1 as select workflow.save_expense_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('client_request_id', md5('r1')::uuid, 'expense_date', pg_temp.d(0),
  'description', 'r1', 'category_id', pg_temp.cat('Office supplies'), 'amount_before_tax', '100.00', 'tax_amount', '13.00', 'total_amount', '113.00', 'tax_code', 'gst_hst',
  'expense_amount', '100.00', 'itc_amount', '13.00', 'personal_amount', '0.00', 'paid_by_type', 'bank_account', 'paid_by_bank_account_id', md5('b1')::uuid)) as id;
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e1));

create temp table w as select workflow.report_balances(tests.u('alice'), tests.corp('A1'), (current_date - 400), (current_date + 100)) as j;
select ok((select jsonb_array_length(j) >= 3 from w), 'the posted expense produced account rows');
select is((select sum((r ->> 'closing_net')::numeric) from w, jsonb_array_elements(w.j) r), 0.00, 'the closing figures of all accounts sum to zero (the books balance)');
select is((select sum((r ->> 'pl_net')::numeric) from w, jsonb_array_elements(w.j) r where r ->> 'account_type' = 'expense'), 100.00, 'the profit-and-loss movement of expenses is the net amount (tax is not an expense)');
select is(pg_temp.row_of((select j from w), 'Office supplies') ->> 'closing_net', '100.00', 'amounts leave as exact decimal text');

-- the window decides opening, movement and closing
create temp table w2 as select workflow.report_balances(tests.u('alice'), tests.corp('A1'), pg_temp.d(1), pg_temp.d(2)) as j;
select is(pg_temp.row_of((select j from w2), 'Office supplies') ->> 'opening_net', '100.00', 'a later window sees the expense as opening');
select is(pg_temp.row_of((select j from w2), 'Office supplies') ->> 'pl_net', '0.00', 'and no movement in it');
select is(workflow.report_balances(tests.u('alice'), tests.corp('A1'), pg_temp.d(-3), pg_temp.d(-2)), '[]'::jsonb, 'a window before any posting returns nothing');

-- general ledger drill-down
create temp table gl as select workflow.report_general_ledger(tests.u('alice'), tests.corp('A1'),
  (select (r ->> 'account_id')::uuid from w, jsonb_array_elements(w.j) r where r ->> 'name' = 'Office supplies'), current_date - 400, current_date + 100) as j;
select is((select j ->> 'line_count' from gl), '1', 'one line behind the figure');
select is((select j -> 'lines' -> 0 ->> 'source_type' from gl), 'expense', 'with its source document');
select is((select j ->> 'truncated' from gl), 'false', 'not truncated');

-- bad windows and unknown accounts
select throws_ok($$select workflow.report_balances(tests.u('alice'), tests.corp('A1'), current_date, current_date - 1)$$, '22023', null, 'a period that ends before it starts is refused');
select throws_ok($$select workflow.report_balances(tests.u('alice'), tests.corp('A1'), current_date - 3000, current_date)$$, '22023', null, 'more than five years is refused');
select throws_ok($$select workflow.report_general_ledger(tests.u('alice'), tests.corp('A1'), gen_random_uuid(), current_date - 1, current_date)$$, 'P0002', null, 'an unknown account is not found');

-- roles and tenants
select throws_ok($$select workflow.report_balances(tests.u('erin'), tests.corp('A1'), current_date - 30, current_date)$$, 'P0002', null, 'a Viewer cannot read the full reports (report.read)');
select throws_ok($$select workflow.report_balances(tests.u('bob'), tests.corp('A1'), current_date - 30, current_date)$$, 'P0002', null, 'another workspace cannot');
select lives_ok($$select workflow.report_balances(tests.u('dave'), tests.corp('A1'), current_date - 30, current_date)$$, 'a Bookkeeper can');
select throws_ok($$select workflow.report_general_ledger(tests.u('bob'), tests.corp('A1'), gen_random_uuid(), current_date - 30, current_date)$$, 'P0002', null, 'another workspace cannot read the general ledger either');

-- exports are audited and need export.create (a Viewer lacks it; so does anyone outside the workspace)
select workflow.log_report_export(tests.u('alice'), tests.corp('A1'), 'trial-balance', current_date - 30, current_date, 'csv');
reset role;
select is((select count(*)::int from audit.audit_logs where action = 'report.exported' and corporation_id = tests.corp('A1') and entity_id = 'trial-balance'), 1, 'the export is in the audit log');
select tests.login_as_service();
select throws_ok($$select workflow.log_report_export(tests.u('erin'), tests.corp('A1'), 'trial-balance', current_date - 30, current_date, 'csv')$$, 'P0002', null, 'a Viewer cannot export');
select throws_ok($$select workflow.log_report_export(tests.u('bob'), tests.corp('A1'), 'trial-balance', current_date - 30, current_date, 'csv')$$, 'P0002', null, 'another workspace cannot');
select throws_ok($$select workflow.log_report_export(tests.u('alice'), tests.corp('A1'), 'Bad Name', current_date - 30, current_date, 'csv')$$, '22023', null, 'an unknown report name is refused');

select * from finish();
rollback;
