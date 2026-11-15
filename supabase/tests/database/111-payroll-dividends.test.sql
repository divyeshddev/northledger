-- Phase 5: payroll recordkeeping (employees, runs, approval, pay, reversal, remittances) and dividends. A payroll run balances,
-- a dividend never touches an expense or payroll account, locked months refuse everything, and roles and tenants hold.
begin;
select no_plan();
select tests.build_world();

create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.bal(p_corp uuid, p_key text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corp and a.system_key = p_key $$;
create function pg_temp.expense_total(p_corp uuid) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corp and a.account_type = 'expense' $$;
create function pg_temp.fp(p_corp uuid, p_date date) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = p_corp and p_date between period_start and period_end $$;
-- the lines packages/domain buildPayrollApprove returns, built from the stored items
create function pg_temp.approve_lines(p_corp uuid, p_run uuid) returns jsonb language plpgsql security definer as $$
declare t record; v jsonb := '[]'::jsonb;
begin
  select coalesce(sum(gross_wages), 0) g, coalesce(sum(employer_cpp), 0) ecpp, coalesce(sum(employer_ei), 0) eei, coalesce(sum(employer_benefits), 0) eben,
         coalesce(sum(federal_tax + provincial_tax + cpp + cpp2 + ei), 0) cra, coalesce(sum(other_deductions), 0) oth, coalesce(sum(net_pay), 0) net into t
    from public.payroll_run_items where corporation_id = p_corp and payroll_run_id = p_run;
  v := jsonb_build_array(jsonb_build_object('system_key', 'salaries', 'debit', t.g));
  if t.ecpp > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'employer_cpp', 'debit', t.ecpp)); end if;
  if t.eei > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'employer_ei', 'debit', t.eei)); end if;
  if t.eben > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'employer_benefits', 'debit', t.eben)); end if;
  if t.cra > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'payroll_deductions', 'credit', t.cra)); end if;
  if t.ecpp + t.eei > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'employer_contrib_payable', 'credit', t.ecpp + t.eei)); end if;
  if t.oth + t.eben > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'accrued_liabilities', 'credit', t.oth + t.eben)); end if;
  if t.net > 0 then v := v || jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'credit', t.net)); end if;
  return v;
end $$;
create function pg_temp.doc(p_corp uuid) returns uuid language sql security definer as $$ select id from public.documents where corporation_id = p_corp order by file_name limit 1 $$;
create function pg_temp.run_net(p_corp uuid, p_run uuid) returns numeric language sql security definer as $$
  select coalesce(sum(net_pay), 0) from public.payroll_run_items where corporation_id = p_corp and payroll_run_id = p_run $$;
create function pg_temp.item(p_emp uuid, p_gross numeric, p_ded numeric) returns jsonb language sql as $$
  select jsonb_build_object('employee_id', p_emp, 'gross_wages', p_gross, 'federal_tax', p_ded, 'net_pay', p_gross - p_ded) $$;
grant execute on function pg_temp.doc(uuid), pg_temp.d(integer), pg_temp.bal(uuid, text), pg_temp.expense_total(uuid), pg_temp.fp(uuid, date), pg_temp.approve_lines(uuid, uuid),
  pg_temp.run_net(uuid, uuid), pg_temp.item(uuid, numeric, numeric) to public;

insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing');
insert into public.shareholders (id, corporation_id, name) values (md5('s1')::uuid, tests.corp('A1'), 'Sam Owner'), (md5('s2')::uuid, tests.corp('A1'), 'Pat Owner');

-- ── 1. employees: roles, strict keys, no SIN ─────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.save_employee(tests.u('dave'), tests.corp('A1'), null, '{"full_name":"X","province_of_employment":"ON"}')$$, '42501', null, 'a Bookkeeper cannot add an employee');
select throws_ok($$select workflow.save_employee(tests.u('erin'), tests.corp('A1'), null, '{"full_name":"X","province_of_employment":"ON"}')$$, '42501', null, 'a Viewer cannot');
select throws_ok($$select workflow.save_employee(tests.u('frank'), tests.corp('A1'), null, '{"full_name":"X","province_of_employment":"ON"}')$$, '42501', null, 'an Accountant reviews payroll but does not enter employees');
select throws_ok($$select workflow.save_employee(tests.u('alice'), tests.corp('A1'), null, '{"full_name":"X","province_of_employment":"ON","sin":"123456789"}')$$, '22023', null, 'no SIN (or any unknown field) can be stored');
select throws_ok($$select workflow.save_employee(tests.u('alice'), tests.corp('A1'), null, '{"full_name":"X","province_of_employment":"ZZ"}')$$, '23514', null, 'the province must be a Canadian province or territory');
create temp table em1 as select workflow.save_employee(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('full_name', 'Sam Owner', 'province_of_employment', 'ON', 'shareholder_id', md5('s1')::uuid)) as id;
create temp table em2 as select workflow.save_employee(tests.u('carol'), tests.corp('A1'), null, '{"full_name":"Ann Worker","province_of_employment":"ON"}') as id;
select throws_ok($$select workflow.save_employee(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('full_name', 'Dup', 'province_of_employment', 'ON', 'shareholder_id', md5('s1')::uuid))$$, '23505', null, 'a shareholder links to one employee only');
select throws_ok($$select workflow.save_employee(tests.u('alice'), tests.corp('A2'), (select id from em1), '{"full_name":"Moved","province_of_employment":"ON"}')$$, 'P0002', null, 'an employee of another corporation is not found');
select throws_ok($$select workflow.save_employee(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('full_name', 'Cross', 'province_of_employment', 'ON', 'shareholder_id', md5('s-other')::uuid))$$, '23503', null, 'a shareholder of another corporation cannot be linked (composite foreign key)');

-- ── 2. EI eligibility is a reviewable field and nothing is assumed ───────────────────────────────────────────────────────
select throws_ok($$select workflow.save_payroll_profile(tests.u('alice'), tests.corp('A1'), (select id from em1), '{"effective_from":"2026-01-01","ei_eligibility_status":"not_insurable"}')$$, '22023', null, 'an EI decision needs a reason');
create temp table pf1 as select workflow.save_payroll_profile(tests.u('alice'), tests.corp('A1'), (select id from em1), '{"effective_from":"2026-01-01","annual_salary":"60000.00","ownership_percentage":"60"}') as id;
select tests.logout();
select is((select ei_eligibility_status from public.payroll_profiles where id = (select id from pf1)), 'unreviewed', 'a new profile starts as unreviewed: no assumption either way for a shareholder');
select tests.login_as_service();
select throws_ok($$select workflow.review_employee_ei(tests.u('dave'), tests.corp('A1'), (select id from em1), 'not_insurable', 'Controls more than 40 percent of the votes')$$, '42501', null, 'a Bookkeeper cannot review EI eligibility');
select lives_ok($$select workflow.review_employee_ei(tests.u('frank'), tests.corp('A1'), (select id from em1), 'not_insurable', 'Controls more than 40 percent of the votes')$$, 'the Accountant records an EI decision with a reason');
select throws_ok($$select workflow.save_payroll_profile(tests.u('alice'), tests.corp('A1'), (select id from em1), '{"effective_from":"2025-06-01"}')$$, '22023', null, 'profile history is not rewritten: an earlier start is refused');
select lives_ok($$select workflow.save_payroll_profile(tests.u('alice'), tests.corp('A1'), (select id from em1), '{"effective_from":"2026-06-01","annual_salary":"70000.00","ei_eligibility_status":"not_insurable","ei_review_reason":"Confirmed with the accountant"}')$$, 'a later profile closes the earlier one');
select tests.logout();
select is((select effective_to from public.payroll_profiles where id = (select id from pf1)), date '2026-05-31', 'the earlier profile ended the day before');
select is((select count(*)::int from public.payroll_profiles where corporation_id = tests.corp('A1') and employee_id = (select id from em1) and effective_to is null), 1, 'one open profile per employee');

-- ── 3. a run is entered, not calculated; a run that does not balance cannot be approved ──────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.save_payroll_run(tests.u('dave'), tests.corp('A1'), null, '{}')$$, '42501', null, 'a Bookkeeper cannot enter a run');
select throws_ok($$select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0), 'items', '[]'::jsonb))$$, '22023', null, 'a run needs at least one line');
select throws_ok($$select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0),
  'items', jsonb_build_array(pg_temp.item((select id from em1), 1000, 100) || '{"sin":"1"}'::jsonb)))$$, '22023', null, 'a line with an unknown field (a SIN, a calculated amount) is refused');
select throws_ok($$select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0),
  'items', jsonb_build_array(pg_temp.item((select id from em1), 1000, 100), pg_temp.item((select id from em1), 500, 50))))$$, '23505', null, 'an employee cannot appear twice in a run');
create temp table r_bad as select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0),
  'items', jsonb_build_array(jsonb_build_object('employee_id', (select id from em1), 'gross_wages', 1000, 'federal_tax', 100, 'net_pay', 850)))) as id;
select throws_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r_bad), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r_bad)))$$, '22023', null, 'net pay that is not gross less the deductions cannot be approved');
select lives_ok($$select workflow.delete_payroll_run_draft(tests.u('alice'), tests.corp('A1'), (select id from r_bad))$$, 'a draft can be deleted');

-- the run used below: one employee, every column filled
create temp table r1 as select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0),
  'client_request_id', md5('r1')::uuid, 'items', jsonb_build_array(jsonb_build_object('employee_id', (select id from em1), 'gross_wages', '5000.00', 'federal_tax', '700.00', 'provincial_tax', '300.00',
  'cpp', '280.00', 'cpp2', '0.00', 'ei', '81.50', 'other_deductions', '10.00', 'net_pay', '3628.50', 'employer_cpp', '280.00', 'employer_ei', '114.10', 'employer_benefits', '50.00')))) as id;
select is(workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0),
  'client_request_id', md5('r1')::uuid, 'items', jsonb_build_array(pg_temp.item((select id from em1), 1, 0)))), (select id from r1), 'the same client request id returns the same draft (idempotent)');
select throws_ok($$select workflow.review_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1))$$, '42501', null, 'review is the Accountant''s step (payroll.review)');
select lives_ok($$select workflow.review_payroll_run(tests.u('frank'), tests.corp('A1'), (select id from r1))$$, 'the Accountant marks the run reviewed');
select tests.logout();
select is((select status from public.payroll_runs where id = (select id from r1)), 'reviewed', 'status: reviewed');
select is((select total_payroll_cost from public.payroll_run_totals where payroll_run_id = (select id from r1)), '5444.10', 'total payroll cost = gross + employer CPP + employer EI + benefits');
select is((select total_deductions from public.payroll_run_totals where payroll_run_id = (select id from r1)), '1371.50', 'total deductions include the other deductions');
select tests.login_as_service();
select lives_ok($$select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0),
  'items', jsonb_build_array(jsonb_build_object('employee_id', (select id from em1), 'gross_wages', '5000.00', 'federal_tax', '700.00', 'provincial_tax', '300.00',
  'cpp', '280.00', 'cpp2', '0.00', 'ei', '81.50', 'other_deductions', '10.00', 'net_pay', '3628.50', 'employer_cpp', '280.00', 'employer_ei', '114.10', 'employer_benefits', '50.00'))))$$, 'editing a reviewed run is allowed');
select tests.logout();
select is((select status from public.payroll_runs where id = (select id from r1)), 'draft', 'an edited run goes back to draft: the review no longer stands');

-- ── 4. approval posts one balanced entry (R11a) ──────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.approve_payroll_run(tests.u('dave'), tests.corp('A1'), (select id from r1), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r1)))$$, '42501', null, 'a Bookkeeper cannot approve');
select throws_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), null,
  '[{"system_key":"salaries","debit":6000.00},{"system_key":"net_pay_payable","credit":6000.00}]'::jsonb)$$, 'NL013', null, 'an entry that does not match the stored amounts is refused by the verifier');
select throws_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), 99, pg_temp.approve_lines(tests.corp('A1'), (select id from r1)))$$, '40001', null, 'a stale row version is refused');
create temp table ap1 as select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r1))) as id;
select is(workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r1))), (select id from ap1), 'approving again returns the same entry (idempotent, posts once)');
select throws_ok($$select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), jsonb_build_object('pay_period_start', pg_temp.d(0) - 30, 'pay_period_end', pg_temp.d(0) - 1, 'payment_date', pg_temp.d(0), 'items', jsonb_build_array(pg_temp.item((select id from em1), 1, 0))))$$, '42501', null, 'an approved run cannot be edited');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'salaries'), 5000.00, 'R11a: salaries expense = gross');
select is(pg_temp.bal(tests.corp('A1'), 'employer_cpp') + pg_temp.bal(tests.corp('A1'), 'employer_ei') + pg_temp.bal(tests.corp('A1'), 'employer_benefits'), 444.10, 'R11a: employer contributions and benefits are expenses');
select is(pg_temp.bal(tests.corp('A1'), 'payroll_deductions'), -1361.50, 'R11a: income tax, CPP and EI withheld are owed to the CRA');
select is(pg_temp.bal(tests.corp('A1'), 'employer_contrib_payable'), -394.10, 'R11a: employer CPP and EI are owed to the CRA');
select is(pg_temp.bal(tests.corp('A1'), 'accrued_liabilities'), -60.00, 'R11a: other deductions and employer benefits are NOT CRA money (accrued liabilities)');
select is(pg_temp.bal(tests.corp('A1'), 'net_pay_payable'), -3628.50, 'R11a: net pay is owed to the employee');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'a payroll run balances: the trial balance sums to zero');
select is((select status from public.payroll_runs where id = (select id from r1)), 'approved', 'status: approved');
select is((select entry_date from ledger.journal_entries where id = (select id from ap1)), pg_temp.d(0), 'the entry is dated at the payment date');

-- ── 5. paying the net (R11b), by bank or by a credit to the shareholder loan ────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), pg_temp.d(0) - 2, 'bank_account', md5('b1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 3628.50), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 3628.50)))$$, '22023', null, 'the date paid cannot be before the payment date');
select throws_ok($$select workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), pg_temp.d(0), 'bank_account', md5('b1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 3000.00), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 3000.00)))$$, 'NL013', null, 'a settlement that does not equal the net pay is refused');
create temp table pay1 as select workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), pg_temp.d(0), 'bank_account', md5('b1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 3628.50), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 3628.50))) as id;
select is(workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r1), pg_temp.d(0), 'bank_account', md5('b1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 3628.50), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 3628.50))), (select id from pay1), 'paying again returns the same entry');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'net_pay_payable'), 0.00, 'R11b: net pay payable is cleared');
select is((select status from public.payroll_runs where id = (select id from r1)), 'paid', 'status: paid');

-- a second run for a shareholder who is credited instead of paid
select tests.login_as_service();
create temp table r2 as select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0), 'pay_period_end', pg_temp.d(0) + 27, 'payment_date', pg_temp.d(0) + 28,
  'items', jsonb_build_array(pg_temp.item((select id from em1), 2000, 200)))) as id;
create temp table r3 as select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(0), 'pay_period_end', pg_temp.d(0) + 27, 'payment_date', pg_temp.d(0) + 28,
  'items', jsonb_build_array(pg_temp.item((select id from em2), 1000, 100)))) as id;
select lives_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r2), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r2)))$$, 'run 2 is approved');
select lives_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r3), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r3)))$$, 'run 3 is approved');
select throws_ok($$select workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r3), pg_temp.d(0) + 28, 'shareholder_loan', null,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 900.00), jsonb_build_object('system_key', 'shareholder_loan:' || md5('s1')::uuid, 'credit', 900.00, 'shareholder_id', md5('s1')::uuid)))$$, '22023', null, 'net pay can be credited to a loan only when every employee on the run is a shareholder');
select lives_ok($$select workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r2), pg_temp.d(0) + 28, 'shareholder_loan', null,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 1800.00), jsonb_build_object('system_key', 'shareholder_loan:' || md5('s1')::uuid, 'credit', 1800.00, 'shareholder_id', md5('s1')::uuid)))$$, 'net pay credited to the shareholder loan');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'net_pay_payable'), -900.00, 'only the unpaid run (run 3) still owes net pay');
select is((select coalesce(sum(credit - debit), 0) from ledger.journal_lines where corporation_id = tests.corp('A1') and shareholder_id = md5('s1')::uuid), 1800.00, 'the shareholder loan statement shows the credit (owed to the shareholder)');

-- ── 6. reversal ─────────────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.reverse_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r3), pg_temp.d(0) + 29, 'no')$$, '22023', null, 'a reversal needs a reason');
select throws_ok($$select workflow.reverse_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r3), pg_temp.d(0) + 20, 'entered twice by mistake')$$, '22023', null, 'a reversal cannot be dated before the payment');
select lives_ok($$select workflow.reverse_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r3), pg_temp.d(0) + 29, 'entered twice by mistake')$$, 'an approved run is reversed');
select lives_ok($$select workflow.reverse_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r3), pg_temp.d(0) + 29, 'entered twice by mistake')$$, 'reversing twice does nothing');
select tests.logout();
select is((select status from public.payroll_runs where id = (select id from r3)), 'reversed', 'status: reversed');
select is(pg_temp.bal(tests.corp('A1'), 'net_pay_payable'), 0.00, 'the reversal cleared the net pay owed');
select is((select count(*)::int from public.payroll_ytd where corporation_id = tests.corp('A1') and employee_id = (select id from em2)), 0, 'a reversed run is not in year-to-date');
select is((select gross_wages from public.payroll_ytd where corporation_id = tests.corp('A1') and employee_id = (select id from em1) and tax_year = extract(year from pg_temp.d(0))::int), '7000.00', 'year-to-date sums approved and paid runs only');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance still sums to zero');

-- ── 7. remittances: what is owed to the CRA and what was paid ──────────────────────────────────────────────────────────────
-- owed now: run 1 (1361.50 + 394.10) and run 2 (200.00 tax, no CPP or EI entered)
select is(pg_temp.bal(tests.corp('A1'), 'payroll_deductions') + pg_temp.bal(tests.corp('A1'), 'employer_contrib_payable'), -1955.60, 'RECONCILIATION: CRA payroll liabilities = approved deductions and employer amounts (1361.50 + 394.10 + 200.00)');
select tests.login_as_service();
select throws_ok($$select workflow.record_payroll_remittance(tests.u('dave'), tests.corp('A1'), jsonb_build_object('window_start', pg_temp.d(0), 'window_end', pg_temp.d(0), 'payment_date', pg_temp.d(0) + 10, 'bank_account_id', md5('b1')::uuid, 'deductions_amount', 10, 'employer_amount', 0, 'client_request_id', md5('rm0')::uuid),
  '[]'::jsonb)$$, '42501', null, 'a Bookkeeper cannot record a remittance');
select throws_ok($$select workflow.record_payroll_remittance(tests.u('alice'), tests.corp('A1'), jsonb_build_object('window_start', date_trunc('month', pg_temp.d(0))::date, 'window_end', pg_temp.d(0), 'payment_date', pg_temp.d(0) + 10, 'bank_account_id', md5('b1')::uuid, 'deductions_amount', 1561.51, 'employer_amount', 0, 'client_request_id', md5('rm-over')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'payroll_deductions', 'debit', 1561.51), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 1561.51)))$$, '22023', null, 'more than is owed cannot be remitted');
create temp table rm1 as select workflow.record_payroll_remittance(tests.u('alice'), tests.corp('A1'), jsonb_build_object('window_start', date_trunc('month', pg_temp.d(0))::date, 'window_end', pg_temp.d(0), 'payment_date', pg_temp.d(0) + 10, 'bank_account_id', md5('b1')::uuid,
  'deductions_amount', 1361.50, 'employer_amount', 394.10, 'client_request_id', md5('rm1')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'payroll_deductions', 'debit', 1361.50), jsonb_build_object('system_key', 'employer_contrib_payable', 'debit', 394.10), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 1755.60))) as id;
select throws_ok($$select workflow.record_payroll_remittance(tests.u('alice'), tests.corp('A1'), jsonb_build_object('window_start', date_trunc('month', pg_temp.d(0))::date, 'window_end', pg_temp.d(0), 'payment_date', pg_temp.d(0) + 10, 'bank_account_id', md5('b1')::uuid,
  'deductions_amount', 5.00, 'employer_amount', 0, 'client_request_id', md5('rm2')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'payroll_deductions', 'debit', 4.00), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 4.00)))$$, 'NL013', null, 'a remittance entry that does not match is refused');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'payroll_deductions') + pg_temp.bal(tests.corp('A1'), 'employer_contrib_payable'), -200.00, 'RECONCILIATION: after the remittance only run 2''s 200.00 is still owed');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero after a remittance');

-- ── 8. locked months refuse payroll and dividends ─────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table r4 as select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(1), 'pay_period_end', pg_temp.d(1) + 20, 'payment_date', pg_temp.d(1) + 1,
  'items', jsonb_build_array(pg_temp.item((select id from em1), 100, 10)))) as id;
select lives_ok($$select workflow.lock_period(tests.u('alice'), tests.corp('A1'), pg_temp.fp(tests.corp('A1'), pg_temp.d(1)), 'Month closed')$$, 'the Owner locks a month');
select throws_ok($$select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(1), 'pay_period_end', pg_temp.d(1) + 20, 'payment_date', pg_temp.d(1) + 2,
  'items', jsonb_build_array(pg_temp.item((select id from em1), 100, 10))))$$, 'NL010', null, 'a payroll run cannot even be entered with a payment date in a locked month');
select throws_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r4), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r4)))$$, 'NL010', null, 'a payroll run cannot be approved into a locked month');
select throws_ok($$select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s1')::uuid, 'declaration_date', pg_temp.d(1) + 1, 'payment_date', pg_temp.d(1) + 2, 'dividend_type', 'non_eligible', 'gross_amount', 100, 'client_request_id', md5('dv-lock')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_declared', 'debit', 100, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'dividends_payable', 'credit', 100, 'shareholder_id', md5('s1')::uuid)))$$, 'NL010', null, 'a dividend cannot be declared into a locked month');
select throws_ok($$select workflow.record_payroll_remittance(tests.u('alice'), tests.corp('A1'), jsonb_build_object('window_start', pg_temp.d(1), 'window_end', pg_temp.d(1), 'payment_date', pg_temp.d(1) + 1, 'bank_account_id', md5('b1')::uuid, 'deductions_amount', 10, 'employer_amount', 0, 'client_request_id', md5('rm-lock')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'payroll_deductions', 'debit', 10), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 10)))$$, 'NL010', null, 'a remittance cannot be dated into a locked month');
select tests.logout();


-- ── 8b. a lock must not strand an open item: pay, settle and reverse in a later open month after the earlier month locked ──
select tests.login_as_service();
create temp table r5 as select workflow.save_payroll_run(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('pay_period_start', pg_temp.d(2) - 28, 'pay_period_end', pg_temp.d(2) - 1, 'payment_date', pg_temp.d(2),
  'items', jsonb_build_array(pg_temp.item((select id from em1), 100, 10)))) as id;
select lives_ok($$select workflow.approve_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r5), null, pg_temp.approve_lines(tests.corp('A1'), (select id from r5)))$$, 'a run is approved in its month');
create temp table dv5 as select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s1')::uuid, 'declaration_date', pg_temp.d(2), 'payment_date', pg_temp.d(3), 'dividend_type', 'non_eligible', 'gross_amount', 50, 'client_request_id', md5('dv5')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_declared', 'debit', 50, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'dividends_payable', 'credit', 50, 'shareholder_id', md5('s1')::uuid))) as id;
select lives_ok($$select workflow.lock_period(tests.u('alice'), tests.corp('A1'), pg_temp.fp(tests.corp('A1'), pg_temp.d(2)), 'Month closed')$$, 'the month of the approval and the declaration is locked');
select lives_ok($$select workflow.pay_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r5), pg_temp.d(3), 'bank_account', md5('b1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'net_pay_payable', 'debit', 90.00), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 90.00)))$$, 'the net pay can still be recorded as paid in the next open month');
select lives_ok($$select workflow.settle_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv5), pg_temp.d(3), 'bank_account', md5('b1')::uuid, null,
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_payable', 'debit', 50, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 50)))$$, 'a declared dividend can still be paid in the next open month');
select lives_ok($$select workflow.reverse_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r5), pg_temp.d(3), 'Reversed in the next open month')$$, 'a run can be reversed with a date in an open month (the reversal is dated there; the locked month is untouched)');
select lives_ok($$select workflow.cancel_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv5), pg_temp.d(3), 'Cancelled in the next open month')$$, 'a dividend can be cancelled the same way');
select throws_ok($$select workflow.reverse_payroll_run(tests.u('alice'), tests.corp('A1'), (select id from r2), pg_temp.d(1), 'Back-dated into a locked month')$$, 'NL010', null, 'but a reversal dated into the locked month is refused');
select tests.logout();

-- ── 9. dividends: never an expense, never payroll ────────────────────────────────────────────────────────────────────────
create temp table before_totals as select pg_temp.expense_total(tests.corp('A1')) as exp, pg_temp.bal(tests.corp('A1'), 'payroll_deductions') as ded, pg_temp.bal(tests.corp('A1'), 'net_pay_payable') as net,
  pg_temp.bal(tests.corp('A1'), 'salaries') as sal;
select tests.login_as_service();
select throws_ok($$select workflow.declare_dividend(tests.u('dave'), tests.corp('A1'), '{}'::jsonb, '[]'::jsonb)$$, '42501', null, 'a Bookkeeper cannot declare a dividend');
select throws_ok($$select workflow.declare_dividend(tests.u('frank'), tests.corp('A1'), '{}'::jsonb, '[]'::jsonb)$$, '42501', null, 'an Accountant cannot either (dividend.write is Owner and Admin)');
select throws_ok($$select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s1')::uuid, 'declaration_date', pg_temp.d(0), 'payment_date', pg_temp.d(0), 'dividend_type', 'non_eligible', 'gross_amount', 1000, 'client_request_id', md5('dv-sal')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'salaries', 'debit', 1000), jsonb_build_object('system_key', 'dividends_payable', 'credit', 1000, 'shareholder_id', md5('s1')::uuid)))$$, 'NL013', null, 'a dividend entry that touches a salary (expense) account is refused');
select throws_ok($$select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s-other')::uuid, 'declaration_date', pg_temp.d(0), 'payment_date', pg_temp.d(0), 'dividend_type', 'non_eligible', 'gross_amount', 1000, 'client_request_id', md5('dv-x')::uuid),
  '[]'::jsonb)$$, '22023', null, 'the shareholder must belong to this corporation');
select throws_ok($$select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s1')::uuid, 'declaration_date', pg_temp.d(0), 'payment_date', pg_temp.d(0), 'dividend_type', 'non_eligible', 'gross_amount', 1000, 'client_request_id', md5('dv-bad')::uuid),
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_declared', 'debit', 900), jsonb_build_object('system_key', 'dividends_payable', 'credit', 900, 'shareholder_id', md5('s1')::uuid)))$$, 'NL013', null, 'the declaration must equal the dividend');
create temp table dv1 as select workflow.declare_dividend(tests.u('alice'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s1')::uuid, 'declaration_date', pg_temp.d(0), 'payment_date', pg_temp.d(0) + 5, 'dividend_type', 'eligible', 'gross_amount', 1000.00,
  'client_request_id', md5('dv1')::uuid), jsonb_build_array(jsonb_build_object('system_key', 'dividends_declared', 'debit', 1000.00, 'shareholder_id', md5('s1')::uuid),
  jsonb_build_object('system_key', 'dividends_payable', 'credit', 1000.00, 'shareholder_id', md5('s1')::uuid))) as id;
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'dividends_declared'), 1000.00, 'R12a: dividends declared (equity) is debited');
select is(pg_temp.bal(tests.corp('A1'), 'dividends_payable'), -1000.00, 'R12a: a dividend payable is created');
select is(pg_temp.expense_total(tests.corp('A1')), (select exp from before_totals), 'a dividend declaration changes no expense account');
select is((select tax_year from public.dividend_distributions where id = (select id from dv1)), extract(year from pg_temp.d(0) + 5)::int, 'the tax year follows the payment date');
select tests.login_as_service();
select throws_ok($$select workflow.settle_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv1), pg_temp.d(0) - 1, 'bank_account', md5('b1')::uuid, null, '[]'::jsonb)$$, '22023', null, 'a dividend cannot be paid before it is declared');
select throws_ok($$select workflow.settle_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv1), pg_temp.d(0) + 5, 'bank_account', md5('b1')::uuid, null,
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_payable', 'debit', 1000.00, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'salaries', 'credit', 1000.00)))$$, 'NL013', null, 'settlement through a salary account is refused');
select throws_ok($$select workflow.settle_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv1), pg_temp.d(0) + 5, 'shareholder_loan', null, null,
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_payable', 'debit', 1000.00, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 1000.00)))$$, 'NL013', null, 'settlement by loan credit must credit the loan, not the bank');
create temp table st1 as select workflow.settle_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv1), pg_temp.d(0) + 5, 'bank_account', md5('b1')::uuid, 'EFT 1001',
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_payable', 'debit', 1000.00, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 1000.00))) as id;
select is(workflow.settle_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv1), pg_temp.d(0) + 5, 'bank_account', md5('b1')::uuid, 'EFT 1001',
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_payable', 'debit', 1000.00, 'shareholder_id', md5('s1')::uuid), jsonb_build_object('system_key', 'bank:' || md5('b1')::uuid, 'credit', 1000.00))), (select id from st1), 'settling again returns the same entry');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'dividends_payable'), 0.00, 'R12b: the dividend payable is cleared by the bank payment');
select is((select status from public.dividend_distributions where id = (select id from dv1)), 'paid', 'status: paid');
select is(pg_temp.expense_total(tests.corp('A1')), (select exp from before_totals), 'RECONCILIATION: declaring and paying a dividend changed no expense account');
select is(pg_temp.bal(tests.corp('A1'), 'payroll_deductions'), (select ded from before_totals), 'and created no payroll deduction (no CPP, EI or withholding on a dividend)');
select is(pg_temp.bal(tests.corp('A1'), 'net_pay_payable'), (select net from before_totals), 'and no net pay');
select is(pg_temp.bal(tests.corp('A1'), 'salaries'), (select sal from before_totals), 'and no salary');
select is((select count(*)::int from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
  where e.corporation_id = tests.corp('A1') and e.source_type = 'dividend' and a.account_type in ('expense', 'revenue')), 0, 'no dividend entry line is on an expense or revenue account');

-- settle by loan credit, T5 status, resolution document, cancellation
select tests.login_as_service();
create temp table dv2 as select workflow.declare_dividend(tests.u('carol'), tests.corp('A1'), jsonb_build_object('shareholder_id', md5('s2')::uuid, 'declaration_date', pg_temp.d(0), 'payment_date', pg_temp.d(0), 'dividend_type', 'non_eligible', 'gross_amount', 500.00,
  'client_request_id', md5('dv2')::uuid), jsonb_build_array(jsonb_build_object('system_key', 'dividends_declared', 'debit', 500.00, 'shareholder_id', md5('s2')::uuid),
  jsonb_build_object('system_key', 'dividends_payable', 'credit', 500.00, 'shareholder_id', md5('s2')::uuid))) as id;
select lives_ok($$select workflow.settle_dividend(tests.u('carol'), tests.corp('A1'), (select id from dv2), pg_temp.d(0), 'shareholder_loan', null, null,
  jsonb_build_array(jsonb_build_object('system_key', 'dividends_payable', 'debit', 500.00, 'shareholder_id', md5('s2')::uuid), jsonb_build_object('system_key', 'shareholder_loan:' || md5('s2')::uuid, 'credit', 500.00, 'shareholder_id', md5('s2')::uuid)))$$, 'R12c: a dividend credited to the shareholder loan');
select lives_ok($$select workflow.update_dividend_records(tests.u('alice'), tests.corp('A1'), (select id from dv1), '{"t5_status":"in_preparation","notes":"Slip to be prepared by the accountant"}')$$, 'the T5 preparation status can change on a paid dividend');
select throws_ok($$select workflow.update_dividend_records(tests.u('alice'), tests.corp('A1'), (select id from dv1), '{"gross_amount":5}')$$, '22023', null, 'the amount can never be changed through the records function');
select throws_ok($$select workflow.update_dividend_records(tests.u('alice'), tests.corp('A1'), (select id from dv1), jsonb_build_object('supporting_document_id', pg_temp.doc(tests.corp('A2'))))$$, '23503', null, 'a resolution document of another corporation cannot be attached');
select lives_ok($$select workflow.update_dividend_records(tests.u('alice'), tests.corp('A1'), (select id from dv1), jsonb_build_object('supporting_document_id', pg_temp.doc(tests.corp('A1'))))$$, 'the resolution document is attached');
select throws_ok($$select workflow.cancel_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv2), pg_temp.d(0) + 1, 'x')$$, '22023', null, 'a cancellation needs a reason');
select lives_ok($$select workflow.cancel_dividend(tests.u('alice'), tests.corp('A1'), (select id from dv2), pg_temp.d(0) + 1, 'Declared in error')$$, 'a paid dividend is cancelled (payment and declaration reversed)');
select throws_ok($$select workflow.update_dividend_records(tests.u('alice'), tests.corp('A1'), (select id from dv2), '{"notes":"again"}')$$, '42501', null, 'a cancelled dividend cannot change');
select tests.logout();
select is((select status from public.dividend_distributions where id = (select id from dv2)), 'cancelled', 'status: cancelled');
select is((select coalesce(sum(credit - debit), 0) from ledger.journal_lines where corporation_id = tests.corp('A1') and shareholder_id = md5('s2')::uuid), 0.00, 'RECONCILIATION: the cancelled dividend leaves nothing on the shareholder loan');
select is(pg_temp.bal(tests.corp('A1'), 'dividends_declared'), 1000.00, 'only the paid dividend remains in dividends declared');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero');

-- ── 10. tenants and read access ──────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('erin'));
select is((select count(*)::int from public.payroll_runs), 0, 'a Viewer sees no payroll');
select is((select count(*)::int from public.employees), 0, 'a Viewer sees no employees');
select is((select count(*)::int from public.dividend_distributions), 0, 'a Viewer sees no dividends');
select throws_ok($$insert into public.employees (workspace_id, corporation_id, full_name, province_of_employment) values (tests.ws('A'), tests.corp('A1'), 'Hack', 'ON')$$, '42501', null, 'no user session can write an employee');
select tests.logout();
select tests.login_as(tests.u('dave'));
select is((select count(*) > 0 from public.payroll_runs where corporation_id = tests.corp('A1')), true, 'a Bookkeeper can read payroll');
select is((select count(*) > 0 from public.dividend_distributions where corporation_id = tests.corp('A1')), true, 'a Bookkeeper can read dividends');
select throws_ok($$update public.payroll_run_items set gross_wages = 1$$, '42501', null, 'no user session can change a payroll line');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.payroll_runs) + (select count(*)::int from public.employees) + (select count(*)::int from public.dividend_distributions) + (select count(*)::int from public.payroll_remittances), 0, 'another workspace sees none of it');
select tests.logout();
select tests.login_as(tests.u('alice'));
select is((select count(*)::int from public.employees where corporation_id = tests.corp('A2')), 0, 'the Owner sees nothing of another corporation''s employees');
select tests.logout();

select * from finish();
rollback;
