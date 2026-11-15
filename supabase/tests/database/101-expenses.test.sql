-- Phase 4: expenses, paid-by, shareholder loan, unpaid bills (A/P), capital assets, other income, transfers.
begin;
select no_plan();
select tests.build_world();
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.bal(p_corp uuid, p_key text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corp and a.system_key = p_key $$;
create function pg_temp.cat_bal(p_corp uuid, p_name text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join public.expense_categories c on c.corporation_id = l.corporation_id and c.ledger_account_id = l.account_id
   where l.corporation_id = p_corp and c.name = p_name $$;
create function pg_temp.cat_acct(p_name text) returns uuid language sql security definer as $$ select ledger_account_id from public.expense_categories where corporation_id = tests.corp('A1') and name = p_name $$;
grant execute on function pg_temp.cat_acct(text) to public;
create function pg_temp.cat(p_name text) returns uuid language sql security definer as $$ select id from public.expense_categories where corporation_id = tests.corp('A1') and name = p_name $$;
create function pg_temp.exp(p_req text, p_extra jsonb) returns uuid language sql as $$
  select workflow.save_expense_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('client_request_id', md5(p_req)::uuid, 'expense_date', pg_temp.d(0),
    'description', p_req, 'category_id', pg_temp.cat('Office supplies'), 'amount_before_tax', '100.00', 'tax_amount', '13.00', 'total_amount', '113.00', 'tax_code', 'gst_hst',
    'expense_amount', '100.00', 'itc_amount', '13.00', 'personal_amount', '0.00', 'paid_by_type', 'bank_account', 'paid_by_bank_account_id', md5('b1')::uuid) || p_extra) $$;
grant execute on function pg_temp.d(integer), pg_temp.bal(uuid, text), pg_temp.cat_bal(uuid, text), pg_temp.cat(text), pg_temp.exp(text, jsonb) to public;

insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing'),
  (md5('b2')::uuid, tests.corp('A1'), 'Savings', 'savings'), (md5('card1')::uuid, tests.corp('A1'), 'Visa', 'credit_card');
insert into public.shareholders (id, corporation_id, name) values (md5('s1')::uuid, tests.corp('A1'), 'Owner One');

select is((select count(*)::int from public.expense_categories where corporation_id = tests.corp('A1')), 40, 'the default categories were seeded for the corporation');
select tests.login_as_service();

-- 1. corporate-paid, with ITC: tax is not an expense
create temp table e1 as select pg_temp.exp('e1', '{}') as id;
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e1));
select tests.logout();
select is(pg_temp.cat_bal(tests.corp('A1'), 'Office supplies'), 100.00, 'the expense account carries the net amount only');
select is(pg_temp.bal(tests.corp('A1'), 'itc_receivable'), 13.00, 'recoverable GST/HST is an input tax credit receivable, not an expense');
select is((select ledger_account_id is not null from public.bank_accounts where id = md5('b1')::uuid), true, 'the bank ledger account was created in the posting transaction');
select is((select (select a.system_key from ledger.accounts a where a.id = b.ledger_account_id) from public.bank_accounts b where b.id = md5('b1')::uuid), 'bank:' || md5('b1')::uuid::text, 'its system key is bank:<id>');
select tests.login_as_service();
create temp table e1_again as select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e1)) as entry;
select tests.logout();
select is((select count(*)::int from ledger.journal_entries where source_type = 'expense' and source_id = (select id from e1)), 1, 'posting twice posts once (idempotent)');

-- 2. paid personally by the shareholder: credits the shareholder loan with the business share
select tests.login_as_service();
create temp table e2 as select pg_temp.exp('e2', jsonb_build_object('paid_by_type', 'shareholder', 'paid_by_bank_account_id', null, 'paid_by_shareholder_id', md5('s1')::uuid)) as id;
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e2));
select tests.logout();
select is((select balance_owed_to_shareholder from public.shareholder_loan_statement where shareholder_id = md5('s1')::uuid order by entry_date, posted_at desc limit 1), 113.00, 'the shareholder loan statement shows the corporation owes the shareholder 113.00');
select tests.login_as_service();

-- 3. 50% business use: the three paid-by treatments post the same expense and ITC; no personal share reaches an expense account
create temp table e3 as select pg_temp.exp('e3-corp', jsonb_build_object('business_use_percentage', '50', 'expense_amount', '50.00', 'itc_amount', '6.50', 'personal_amount', '56.50',
  'charged_shareholder_id', md5('s1')::uuid)) as id;
create temp table e4 as select pg_temp.exp('e4-sh', jsonb_build_object('business_use_percentage', '50', 'expense_amount', '50.00', 'itc_amount', '6.50', 'personal_amount', '56.50',
  'paid_by_type', 'shareholder', 'paid_by_bank_account_id', null, 'paid_by_shareholder_id', md5('s1')::uuid)) as id;
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e3));
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e4));
select tests.logout();
select is((select sum(l.debit) from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
            join public.expense_categories c on c.corporation_id = l.corporation_id and c.ledger_account_id = l.account_id
            where e.source_id in ((select id from e3), (select id from e4)) and c.name = 'Office supplies'), 100.00, 'both treatments booked 50.00 of expense each: the personal share never reached an expense account');
select is((select sum(l.credit - l.debit) from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
            where e.source_id = (select id from e4) and l.shareholder_id is not null), 56.50, 'shareholder-paid: the loan is credited with the business share only (50.00 + 6.50 ITC)');
select is((select sum(l.debit - l.credit) from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
            where e.source_id = (select id from e3) and l.shareholder_id is not null), 56.50, 'corporate-paid: the personal share is charged to the shareholder loan');

-- 4. meals: limited ITC and a review flag
select tests.login_as_service();
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('meal-bad', jsonb_build_object('category_id', pg_temp.cat('Business meals'),
  'itc_eligible_percentage', '100', 'review_status', 'review_required')))$$, '22023', null, 'meals: a 100 percent ITC is refused (limit from the versioned rule)');
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('meal-noreview', jsonb_build_object('category_id', pg_temp.cat('Business meals'),
  'itc_eligible_percentage', '50', 'expense_amount', '106.50', 'itc_amount', '6.50')))$$, '22023', null, 'meals: must be flagged for review');
select lives_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('meal-ok', jsonb_build_object('category_id', pg_temp.cat('Business meals'),
  'itc_eligible_percentage', '50', 'expense_amount', '106.50', 'itc_amount', '6.50', 'review_status', 'review_required')))$$, 'meals: 50 percent ITC with review posts');
select tests.logout();
select is(pg_temp.cat_bal(tests.corp('A1'), 'Business meals'), 106.50, 'the ledger books the full cost less the restricted ITC (deductibility is a label)');

-- 5. unpaid bill: A/P, partial payments, no overpayment
select tests.login_as_service();
create temp table e5 as select pg_temp.exp('e5-ap', jsonb_build_object('paid_by_type', 'unpaid', 'paid_by_bank_account_id', null)) as id;
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e5));
select tests.pay_expense(tests.u('alice'), tests.corp('A1'), (select id from e5), md5('b1')::uuid, pg_temp.d(0) + 1, 40.00, 'chq 1', md5('pay-a')::uuid);
select throws_ok($$select tests.pay_expense(tests.u('alice'), tests.corp('A1'), (select id from e5), md5('b1')::uuid, pg_temp.d(0) + 1, 100.00, null, md5('pay-b')::uuid)$$, '22023', null, 'paying more than the unpaid balance is refused');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'ap'), -73.00, 'A/P (ledger) after a partial payment');
select is((select sum(unpaid_balance) from public.expense_balances where corporation_id = tests.corp('A1')), 73.00, 'RECONCILIATION: A/P = sum of unpaid expense balances');

-- 6. capital purchase goes to the register and the asset account
select tests.login_as_service();
create temp table e6 as select pg_temp.exp('e6-cap', jsonb_build_object('category_id', pg_temp.cat('Computer equipment'), 'classification', 'capital', 'amount_before_tax', '2000.00',
  'tax_amount', '260.00', 'total_amount', '2260.00', 'expense_amount', '2000.00', 'itc_amount', '260.00')) as id;
select tests.post_expense(tests.u('alice'), tests.corp('A1'), (select id from e6));
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'capital_assets'), 2000.00, 'a capital purchase is an asset, not an operating expense');
select is(pg_temp.cat_bal(tests.corp('A1'), 'Computer equipment'), 0.00, 'and the expense account is untouched');
select is((select cost from public.capital_assets where source_expense_id = (select id from e6)), 2000.00, 'the capital asset register has the asset');

-- 7. void
select tests.login_as_service();
select throws_ok($$select workflow.void_expense(tests.u('alice'), tests.corp('A1'), (select id from e5), current_date, 'has payments')$$, '22023', null, 'a bill with a payment cannot be voided');
select lives_ok($$select workflow.void_expense(tests.u('alice'), tests.corp('A1'), (select id from e6), pg_temp.d(0) + 2, 'Entered twice')$$, 'a posted expense can be voided');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'capital_assets'), 0.00, 'the void reversed the asset');
select is((select count(*)::int from public.capital_assets where source_expense_id = (select id from e6)), 0, 'and removed it from the register');
select throws_ok($$set local role nl_workflow; update public.expenses set total_amount = 1, amount_before_tax = 1, tax_amount = 0, expense_amount = 1, itc_amount = 0 where id = (select id from e1)$$, '42501', null, 'a posted expense cannot be edited, even by the workflow role');
reset role;

-- 8. quick actions, transfer, other income
select tests.login_as_service();
select tests.shareholder_loan_action(tests.u('alice'), tests.corp('A1'), md5('s1')::uuid, 'personal_spend', pg_temp.d(0) + 3, md5('b1')::uuid, 500.00, 'groceries', md5('q1')::uuid);
select tests.shareholder_loan_action(tests.u('alice'), tests.corp('A1'), md5('s1')::uuid, 'put_in', pg_temp.d(0) + 4, md5('b1')::uuid, 100.00, null, md5('q2')::uuid);
select tests.record_bank_transfer(tests.u('alice'), tests.corp('A1'), pg_temp.d(0) + 4, md5('b1')::uuid, md5('b2')::uuid, 250.00, null, md5('tr1')::uuid);
select tests.record_other_income(tests.u('alice'), tests.corp('A1'), jsonb_build_object('received_date', pg_temp.d(0) + 5, 'bank_account_id', md5('b2')::uuid, 'description', 'Refund', 'amount', '20.00', 'client_request_id', md5('oi1')::uuid));
select tests.logout();
select is((select balance_owed_to_shareholder from public.shareholder_loan_statement where shareholder_id = md5('s1')::uuid order by entry_date desc, posted_at desc, line_no desc limit 1),
  (113.00 + 56.50 - 56.50 - 500.00 + 100.00), 'the statement balance equals the sum of every movement (the shareholder now owes the corporation)');
select is(pg_temp.bal(tests.corp('A1'), 'other_income'), -20.00, 'other income is revenue-type');
select is((select count(*)::int from ledger.journal_entries e where e.corporation_id = tests.corp('A1') and e.source_type = 'bank_transfer'), 1, 'one transfer entry');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero');
select is((select sum(l.debit) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
           where l.corporation_id = tests.corp('A1') and a.system_key like 'dividend%'), null, 'no expense touched a dividend account');

-- 9. roles and tenants
select tests.login_as_service();
select throws_ok($$select workflow.save_expense_draft(tests.u('erin'), tests.corp('A1'), null, '{}'::jsonb)$$, '42501', null, 'a Viewer cannot enter an expense');
select throws_ok($$select workflow.review_expense(tests.u('dave'), tests.corp('A1'), (select id from e1), 'reviewed')$$, '42501', null, 'only the Accountant clears the review flag');
select lives_ok($$select workflow.review_expense(tests.u('frank'), tests.corp('A1'), (select id from e1), 'reviewed')$$, 'the Accountant can');
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A2'), (select id from e1))$$, 'P0002', null, 'an expense of another corporation is not found');
select throws_ok($$select tests.post_expense(tests.u('heidi'), tests.corp('A1'), (select id from e1))$$, 'P0002', null, 'another workspace sees nothing');
select tests.logout();

-- 10. verifiers refuse what the rules forbid (Review 15)
select tests.login_as_service();
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('itc-too-big', jsonb_build_object('itc_amount', '13.00', 'expense_amount', '100.00',
  'business_use_percentage', '50')))$$, '22023', null, 'an ITC larger than tax x ITC percent x business use is refused');
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('personal-wrong', jsonb_build_object('business_use_percentage', '50', 'expense_amount', '50.00',
  'itc_amount', '6.50', 'personal_amount', '56.50', 'personal_share_treatment', 'corporation_bears_review')))$$, '22023', null, 'a personal share borne by the corporation needs a review flag');
-- 11. opening balances and adjustments
select tests.logout();
insert into public.opening_balance_sets (id, corporation_id, as_of_date) values (md5('ob1')::uuid, tests.corp('A1'), pg_temp.d(0) - 40);
insert into public.opening_balance_lines (corporation_id, opening_balance_set_id, line_type, amount, bank_account_id) values (tests.corp('A1'), md5('ob1')::uuid, 'bank_balance', 1000.00, md5('b2')::uuid);
insert into public.opening_balance_lines (corporation_id, opening_balance_set_id, line_type, amount, shareholder_id) values (tests.corp('A1'), md5('ob1')::uuid, 'shareholder_loan_owed_to_shareholder', 400.00, md5('s1')::uuid);
select tests.login_as_service();
select lives_ok($$select tests.post_opening_balances(tests.u('alice'), tests.corp('A1'), md5('ob1')::uuid)$$, 'opening balances post');
select lives_ok($$select tests.post_opening_balances(tests.u('alice'), tests.corp('A1'), md5('ob1')::uuid)$$, 'and posting again is an idempotent replay');
select throws_ok($$select workflow.post_adjustment(tests.u('dave'), tests.corp('A1'), md5('adj0')::uuid, current_date, 'bookkeeper tries it', '[]'::jsonb)$$, '42501', null, 'a Bookkeeper cannot post an adjusting entry');
select throws_ok($$select workflow.post_adjustment(tests.u('frank'), tests.corp('A1'), md5('adj1')::uuid, current_date, 'touching a control account', jsonb_build_array(
  jsonb_build_object('system_key', 'ar', 'debit', 10), jsonb_build_object('system_key', 'revenue_services', 'credit', 10)))$$, '42501', null, 'an adjustment cannot touch a control account');
select lives_ok($$select workflow.post_adjustment(tests.u('frank'), tests.corp('A1'), md5('adj2')::uuid, current_date, 'reclass a cost to bank charges', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.cat_acct('Bank charges'), 'debit', 10), jsonb_build_object('account_id', pg_temp.cat_acct('Office supplies'), 'credit', 10)))$$, 'the Accountant can post a balanced adjustment');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'opening_balance_equity'), -600.00, 'the opening difference sits in opening balance equity');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance still sums to zero');

-- 12. Quick Method: no ITC on an operating expense (the database refuses a claimed one and accepts none)
select tests.logout();
insert into public.corporation_gst_methods (workspace_id, corporation_id, method, effective_from) values (tests.ws('A'), tests.corp('A1'), 'quick', date '2020-01-01');
select tests.login_as_service();
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('quick-itc', '{}'::jsonb))$$, '22023', null, 'under the Quick Method an operating expense cannot claim an input tax credit');
select lives_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A1'), pg_temp.exp('quick-ok', jsonb_build_object('itc_amount', '0.00', 'expense_amount', '113.00')))$$, 'and posts with the tax kept in the expense');
select tests.logout();

create function pg_temp.cat2(p_name text) returns uuid language sql security definer as $$ select id from public.expense_categories where corporation_id = tests.corp('A2') and name = p_name $$;
grant execute on function pg_temp.cat2(text) to public;
-- 13. a corporation that is NOT registered for GST/HST: the tax on a receipt stays in the expense, no ITC (Review 17)
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b-a2')::uuid, tests.corp('A2'), 'A2 chequing', 'chequing');
select tests.login_as_service();
create temp table e_unreg as select workflow.save_expense_draft(tests.u('alice'), tests.corp('A2'), null, jsonb_build_object('client_request_id', md5('unreg')::uuid, 'expense_date', pg_temp.d(0),
  'description', 'Unregistered', 'category_id', pg_temp.cat2('Office supplies'),
  'amount_before_tax', '100.00', 'tax_amount', '13.00', 'total_amount', '113.00', 'tax_code', 'gst_hst', 'expense_amount', '113.00', 'itc_amount', '0.00', 'personal_amount', '0.00',
  'paid_by_type', 'bank_account', 'paid_by_bank_account_id', md5('b-a2')::uuid)) as id;
select lives_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A2'), (select id from e_unreg))$$, 'an unregistered corporation posts an expense whose tax stays in the cost');
select throws_ok($$select tests.post_expense(tests.u('alice'), tests.corp('A2'), workflow.save_expense_draft(tests.u('alice'), tests.corp('A2'), null, jsonb_build_object('client_request_id', md5('unreg2')::uuid, 'expense_date', pg_temp.d(0),
  'description', 'Unregistered claims ITC', 'category_id', pg_temp.cat2('Office supplies'),
  'amount_before_tax', '100.00', 'tax_amount', '13.00', 'total_amount', '113.00', 'tax_code', 'gst_hst', 'expense_amount', '100.00', 'itc_amount', '13.00', 'personal_amount', '0.00',
  'paid_by_type', 'bank_account', 'paid_by_bank_account_id', md5('b-a2')::uuid)))$$, '22023', null, 'and cannot claim an input tax credit');
select tests.logout();
select is((select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
            where l.corporation_id = tests.corp('A2') and a.system_key = 'itc_receivable'), 0.00, 'no ITC receivable was recorded for the unregistered corporation');

-- 14. reconciliation: ITC receivable (ledger) = sum of ITC on posted expenses; transfers need bank_account.write
select is(pg_temp.bal(tests.corp('A1'), 'itc_receivable'), (select coalesce(sum(itc_amount), 0) from public.expenses where corporation_id = tests.corp('A1') and status = 'posted'),
  'RECONCILIATION: ITC receivable (ledger) = ITC on posted expenses');
select tests.login_as_service();
select throws_ok($$select tests.record_bank_transfer(tests.u('dave'), tests.corp('A1'), pg_temp.d(0), md5('b1')::uuid, md5('b2')::uuid, 5.00, null, md5('tr-d')::uuid)$$, '42501', null, 'a Bookkeeper cannot record a transfer (bank_account.write)');
select lives_ok($$select tests.record_bank_transfer(tests.u('frank'), tests.corp('A1'), pg_temp.d(0), md5('b1')::uuid, md5('b2')::uuid, 5.00, null, md5('tr-f')::uuid)$$, 'the Accountant can');
select tests.logout();
-- 9. bulk categorization: drafts only, same meal treatment, one transaction, audited
select tests.login_as_service();
create temp table bc1 as select pg_temp.exp('bc-1', '{}'::jsonb) as id;
create temp table bc2 as select pg_temp.exp('bc-2', '{}'::jsonb) as id;
create temp table bc_posted as select id from e1; -- e1 was posted in section 1
create temp table bc_res as select workflow.bulk_categorize_expenses(tests.u('alice'), tests.corp('A1'), pg_temp.cat('Software subscriptions'),
  array[(select id from bc1), (select id from bc2), (select id from bc_posted), md5('no-such-expense')::uuid]) as r;
create temp table bc_meal as select workflow.bulk_categorize_expenses(tests.u('alice'), tests.corp('A1'), pg_temp.cat('Business meals'), array[(select id from bc1)]) as r;
select throws_ok($$select workflow.bulk_categorize_expenses(tests.u('erin'), tests.corp('A1'), pg_temp.cat('Software subscriptions'), array[(select id from bc2)])$$, '42501', null, 'a Viewer cannot move expenses');
select throws_ok($$select workflow.bulk_categorize_expenses(tests.u('alice'), tests.corp('A1'), pg_temp.cat('Software subscriptions'), '{}'::uuid[])$$, '22023', null, 'an empty selection is refused');
select tests.logout();
select is(jsonb_array_length((select r -> 'updated' from bc_res)), 2, 'two drafts were moved');
select is(jsonb_array_length((select r -> 'skipped' from bc_res)), 2, 'the posted expense and the unknown id were reported, not moved');
select is((select category_id from public.expenses where id = (select id from bc1)), pg_temp.cat('Software subscriptions'), 'the draft has the new category');
select is((select category_id from public.expenses where id = (select id from bc_posted)), pg_temp.cat('Office supplies'), 'the posted expense kept its category');
select is(jsonb_array_length((select r -> 'updated' from bc_meal)), 0, 'a draft is not moved into a meals category (different tax treatment)');
select is((select count(*)::int from audit.audit_logs where corporation_id = tests.corp('A1') and action = 'expense.bulk_categorized'), 2, 'each move is audited');
select * from finish();
rollback;
