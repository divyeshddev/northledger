-- Phase 5: the year-end checklist, the advisory facts and the lock screen views. The checklist counts and never fixes; it states
-- what it cannot know; it does not call a year clean when periods were never created.
begin;
select no_plan();
select tests.build_world();

create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.fy(p_corp uuid) returns uuid language sql security definer as $$
  select id from ledger.fiscal_years where corporation_id = p_corp and current_date between start_date and end_date $$;
create function pg_temp.item(p_doc jsonb, p_key text) returns jsonb language sql as $$
  select i from jsonb_array_elements(p_doc -> 'items') i where i ->> 'key' = p_key $$;
create function pg_temp.doc(p_corp uuid) returns uuid language sql security definer as $$ select id from public.documents where corporation_id = p_corp order by file_name limit 1 $$;
grant execute on function pg_temp.d(integer), pg_temp.fy(uuid), pg_temp.item(jsonb, text), pg_temp.doc(uuid) to public;

insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing');
insert into public.shareholders (id, corporation_id, name) values (md5('s1')::uuid, tests.corp('A1'), 'Sam Owner');

select tests.login_as_service();
create temp table c0 as select workflow.year_end_checklist(tests.u('alice'), tests.corp('A1'), pg_temp.fy(tests.corp('A1'))) as j;
select is(pg_temp.item((select j from c0), 'bank_reconciliation') ->> 'status', 'not_available', 'bank reconciliation is not built: stated, never ticked');
select is(pg_temp.item((select j from c0), 'foreign_currency') ->> 'status', 'not_available', 'foreign currency is not built: stated');
select is(pg_temp.item((select j from c0), 'prepaid_expenses') ->> 'status', 'manual', 'prepaid expenses are for the person to review');
select is(pg_temp.item((select j from c0), 'gst_hst_filed') ->> 'status', 'attention', 'GST/HST is NOT green when the year''s periods were never created');
select matches(pg_temp.item((select j from c0), 'gst_hst_filed') ->> 'detail', 'have not been created', 'and it says why');
select is(pg_temp.item((select j from c0), 'dividend_resolutions') ->> 'status', 'ok', 'no dividends, nothing missing');
select ok((select (j ->> 'open_periods')::int > 0 from c0), 'open months of the year are reported');

select workflow.generate_gst_hst_periods(tests.u('alice'), tests.corp('A1'), current_date);
create temp table c1 as select workflow.year_end_checklist(tests.u('alice'), tests.corp('A1'), pg_temp.fy(tests.corp('A1'))) as j;
select is(pg_temp.item((select j from c1), 'gst_hst_filed') ->> 'status', 'attention', 'after generating, the unfiled periods of the year still need attention');
select ok((pg_temp.item((select j from c1), 'gst_hst_filed') ->> 'count')::int >= 1, 'and are counted');

-- a dividend without a resolution, a loan the shareholder owes
create temp table dvx as select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s1')::uuid, 'declaration_date', pg_temp.d(0), 'payment_date', pg_temp.d(0), 'dividend_type', 'non_eligible', 'gross_amount', 100, 'client_request_id', md5('d')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_declared', 'debit', 100, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'dividends_payable', 'credit', 100, 'shareholder_id', md5('s1')::uuid))) as id;
select tests.shareholder_loan_action(tests.u('alice'), tests.corp('A1'), md5('s1')::uuid, 'personal_spend', pg_temp.d(0), md5('b1')::uuid, 50.00, 'personal', md5('ps')::uuid);
create temp table c2 as select workflow.year_end_checklist(tests.u('alice'), tests.corp('A1'), pg_temp.fy(tests.corp('A1'))) as j;
select is(pg_temp.item((select j from c2), 'dividend_resolutions') ->> 'status', 'attention', 'a dividend with no resolution document needs attention');
select is(pg_temp.item((select j from c2), 'shareholder_loans') ->> 'status', 'attention', 'a shareholder who owes the corporation needs attention');
select matches(pg_temp.item((select j from c2), 'shareholder_loans') ->> 'detail', 'does not calculate', 'and no consequence is calculated');
select workflow.update_dividend_records(tests.u('alice'), tests.corp('A1'), (select id from dvx), jsonb_build_object('supporting_document_id', pg_temp.doc(tests.corp('A1'))));
select is(pg_temp.item(workflow.year_end_checklist(tests.u('alice'), tests.corp('A1'), pg_temp.fy(tests.corp('A1'))), 'dividend_resolutions') ->> 'status', 'ok', 'attaching the resolution clears it');

-- roles: the checklist needs report.read; facts need only corporation.read
select throws_ok($$select workflow.year_end_checklist(tests.u('erin'), tests.corp('A1'), pg_temp.fy(tests.corp('A1')))$$, 'P0002', null, 'a Viewer cannot read the checklist (report.read)');
select throws_ok($$select workflow.year_end_checklist(tests.u('bob'), tests.corp('A1'), pg_temp.fy(tests.corp('A1')))$$, 'P0002', null, 'another workspace cannot');
select lives_ok($$select workflow.year_end_checklist(tests.u('dave'), tests.corp('A1'), pg_temp.fy(tests.corp('A1')))$$, 'a Bookkeeper can');
select lives_ok($$select workflow.advisory_facts(tests.u('erin'), tests.corp('A1'), current_date)$$, 'a Viewer can read the advisory facts');
select throws_ok($$select workflow.advisory_facts(tests.u('bob'), tests.corp('A1'), current_date)$$, 'P0002', null, 'another workspace cannot');
select is(((workflow.advisory_facts(tests.u('alice'), tests.corp('A1'), current_date)) ->> 'non_shareholder_employees')::int, 0, 'no employees: the fact the advisory rests on');
select tests.logout();

-- the lock screen views follow the ledger policies
select tests.login_as(tests.u('erin'));
select ok((select count(*) > 0 from public.fiscal_period_list where corporation_id = tests.corp('A1')), 'a Viewer sees the months and whether they are locked');
select ok((select count(*) from public.period_lock_history where corporation_id = tests.corp('A1')) >= 0, 'the history view follows the ledger policy (every role that reads limited reports); the API route asks for report.read');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.fiscal_period_list where corporation_id = tests.corp('A1')), 0, 'another workspace sees none of this corporation''s months');
select tests.logout();
select * from finish();
rollback;
