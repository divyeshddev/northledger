-- Phase 4: invoicing, payments, credit notes, voids. Ledger invariants and the sub-ledger reconciliation.
begin;
select no_plan();
select tests.build_world();

create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.acct(p_corp uuid, p_key text) returns uuid language sql security definer as $$
  select id from ledger.accounts where corporation_id = p_corp and system_key = p_key $$;
create function pg_temp.bal(p_corp uuid, p_key text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corp and a.system_key = p_key $$;
create function pg_temp.probe(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
create function pg_temp.period_of(p_corp uuid, p_date date) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = p_corp and p_date between period_start and period_end $$;
grant execute on function pg_temp.period_of(uuid, date), pg_temp.d(integer), pg_temp.acct(uuid, text), pg_temp.bal(uuid, text), pg_temp.probe(text) to public;

-- fixtures: registered for GST/HST, an Ontario client, a bank account, a contract with 3 time entries
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.clients (id, corporation_id, name, province_for_tax) values
  (md5('c1')::uuid, tests.corp('A1'), 'Client One', 'ON'), (md5('c2')::uuid, tests.corp('A1'), 'Client Two', 'ON');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing'),
  (md5('card1')::uuid, tests.corp('A1'), 'Visa', 'credit_card');
insert into public.contracts (id, corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate)
  values (md5('k1')::uuid, tests.corp('A1'), md5('c1')::uuid, 'C-1', 'Hourly', 'hourly', 'time_hours', 100.00);
insert into public.time_entries (id, corporation_id, contract_id, entry_date, quantity, unit) values
  (md5('t1')::uuid, tests.corp('A1'), md5('k1')::uuid, pg_temp.d(0), 8, 'hours'),
  (md5('t2')::uuid, tests.corp('A1'), md5('k1')::uuid, pg_temp.d(0), 4, 'hours');

-- ── 1. a draft, then issue: number, entry, tax is a liability ───────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table inv1 as select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c1')::uuid, 'contract_id', md5('k1')::uuid, 'issue_date', pg_temp.d(0), 'due_date', pg_temp.d(0) + 30,
  'place_of_supply_province', 'ON', 'subtotal', '1200.00', 'tax_total', '156.00', 'total', '1356.00',
  'client_request_id', md5('req1')::uuid,
  'lines', jsonb_build_array(jsonb_build_object('description', 'Consulting', 'quantity', '12', 'unit_price', '100.00', 'line_total', '1200.00',
    'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '156.00',
    'time_entry_ids', jsonb_build_array(md5('t1')::uuid, md5('t2')::uuid))))) as id;
select tests.logout();
select is((select status from public.invoices where id = (select id from inv1)), 'draft', 'the invoice is a draft');
select is((select invoice_number from public.invoices where id = (select id from inv1)), null, 'a draft has no number');
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('A1') and source_type = 'invoice'), 0, 'a draft posts nothing');
select is((select status from public.time_entries where id = md5('t1')::uuid), 'invoiced', 'time added to the draft is marked invoiced');
select tests.login_as_service();
select is((select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c1')::uuid, 'issue_date', pg_temp.d(0), 'due_date', pg_temp.d(0) + 30, 'subtotal', '0', 'tax_total', '0', 'total', '0',
  'client_request_id', md5('req1')::uuid, 'lines', '[]'::jsonb))), (select id from inv1), 'the same client request id returns the same draft (idempotent create)');
select throws_ok($$select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c1')::uuid, 'issue_date', pg_temp.d(0), 'due_date', pg_temp.d(0) + 30, 'place_of_supply_province', 'ON',
  'subtotal', '100.00', 'tax_total', '13.00', 'total', '113.00', 'lines', jsonb_build_array(jsonb_build_object('description', 'Same time again',
  'quantity', '1', 'unit_price', '100.00', 'line_total', '100.00', 'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '13.00',
  'time_entry_ids', jsonb_build_array(md5('t1')::uuid)))))$$, '22023', null, 'a time entry already on an invoice cannot be billed again');
select throws_ok($$select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c1')::uuid, 'issue_date', pg_temp.d(0), 'due_date', pg_temp.d(0) + 30, 'place_of_supply_province', 'ON',
  'subtotal', '100.00', 'tax_total', '10.00', 'total', '110.00', 'lines', jsonb_build_array(jsonb_build_object('description', 'Wrong tax',
  'quantity', '1', 'unit_price', '100.00', 'line_total', '100.00', 'tax_code', 'gst_hst', 'tax_rate', '10', 'tax_amount', '10.00'))))$$,
  '22023', null, 'a rate that differs from the rate on file for the place of supply is refused');

select lives_ok($$select workflow.issue_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv1))$$, 'the invoice issues');
select tests.logout();
select is((select invoice_number from public.invoices where id = (select id from inv1)), 'INV-0001', 'the first invoice is INV-0001');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 1356.00, 'receivable = invoice total');
select is(pg_temp.bal(tests.corp('A1'), 'gst_collected'), -156.00, 'GST/HST collected is a liability (credit), not revenue');
select is(pg_temp.bal(tests.corp('A1'), 'revenue_services'), -1200.00, 'revenue is the net amount');
select is((select count(*)::int from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
            where e.corporation_id = tests.corp('A1') and e.source_type = 'invoice' and l.tax_code = 'gst_hst:ON:13'), 2, 'revenue and tax lines carry the jurisdiction and rate');
select tests.login_as_service();
select lives_ok($$select workflow.issue_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv1))$$, 'issuing again is an idempotent replay');
select tests.logout();
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('A1') and source_type = 'invoice'), 1, 'and posted nothing new');
select is((select next_value from public.number_sequences where corporation_id = tests.corp('A1') and kind = 'invoice'), 2::bigint, 'and used no number');
select throws_ok($$set local role nl_workflow; update public.invoices set total = 5, subtotal = 5, tax_total = 0 where id = (select id from inv1)$$,
  '42501', null, 'an issued invoice cannot be edited, even by the workflow role');
reset role;
select is(pg_temp.probe($$set local role nl_workflow; delete from public.invoice_lines where invoice_id = (select id from inv1)$$), '42501', 'issued lines cannot be deleted');
reset role;
select throws_ok($$set local role authenticated; insert into public.invoices (corporation_id, client_id, issue_date, due_date) values (tests.corp('A1'), md5('c1')::uuid, current_date, current_date)$$,
  '42501', null, 'authenticated cannot write invoices through the Data API');
reset role;

-- ── 2. payments: partial, then the rest; an overpayment is an unapplied receipt, never forced onto an invoice ───────────────
select tests.login_as_service();
create temp table pay1 as select workflow.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object(
  'client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid, 'payment_date', pg_temp.d(0) + 1, 'amount', '500.00', 'method', 'etransfer',
  'client_request_id', md5('p1')::uuid, 'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from inv1), 'amount', '500.00')))) as id;
select tests.logout();
select is((select balance from public.invoice_balances where invoice_id = (select id from inv1)), 856.00, 'a partial payment leaves the balance');
select is((select derived_status from public.invoice_balances where invoice_id = (select id from inv1)), 'partially_paid', 'status is derived: partially paid');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 856.00, 'receivable follows the payment');
select is((select ledger_account_id is not null from public.bank_accounts where id = md5('b1')::uuid), true, 'the bank ledger account was created with the first posting');
select is(pg_temp.bal(tests.corp('A1'), 'revenue_services'), -1200.00, 'a payment never touches revenue (invoice and payment are one piece of revenue)');
select tests.login_as_service();
select throws_ok($$select workflow.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object(
  'client_id', md5('c1')::uuid, 'bank_account_id', md5('card1')::uuid, 'payment_date', current_date, 'amount', '10.00', 'method', 'cash',
  'client_request_id', md5('p-card')::uuid))$$, '22023', null, 'a client payment cannot be received into a credit card');
select throws_ok($$select workflow.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object(
  'client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid, 'payment_date', pg_temp.d(0) + 2, 'amount', '900.00', 'method', 'cheque',
  'client_request_id', md5('p-over')::uuid, 'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from inv1), 'amount', '900.00'))))$$,
  '22023', null, 'allocating more than the balance is refused');
create temp table pay2 as select workflow.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object(
  'client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid, 'payment_date', pg_temp.d(0) + 2, 'amount', '1000.00', 'method', 'cheque',
  'client_request_id', md5('p2')::uuid, 'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from inv1), 'amount', '856.00')))) as id;
select tests.logout();
select is((select derived_status from public.invoice_balances where invoice_id = (select id from inv1)), 'paid', 'the invoice is paid');
select is((select unapplied from public.payment_unapplied where payment_id = (select id from pay2)), 144.00, 'the 144.00 overpayment is an unapplied receipt');
select is(pg_temp.bal(tests.corp('A1'), 'unapplied_receipts'), -144.00, 'and sits in the unapplied receipts liability');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 0.00, 'receivable is zero');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero');

-- ── 3. credit note: applied to the invoice balance or held as a customer credit ──────────────────────────────────────────
select tests.login_as_service();
create temp table inv2 as select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c1')::uuid, 'issue_date', pg_temp.d(0) + 5, 'due_date', pg_temp.d(0) + 35, 'place_of_supply_province', 'ON',
  'subtotal', '200.00', 'tax_total', '26.00', 'total', '226.00',
  'lines', jsonb_build_array(jsonb_build_object('description', 'Workshop', 'quantity', '1', 'unit_price', '200.00', 'line_total', '200.00',
    'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '26.00')))) as id;
select workflow.issue_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv2));
select throws_ok($$select workflow.void_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv1), current_date, 'should refuse')$$, '22023', null,
  'a paid invoice cannot be voided: issue a credit note instead');
create temp table cn1 as select workflow.save_credit_note_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'invoice_id', (select id from inv2), 'issue_date', pg_temp.d(0) + 6, 'reason', 'Scope reduced', 'subtotal', '100.00', 'tax_total', '13.00', 'total', '113.00',
  'lines', jsonb_build_array(jsonb_build_object('description', 'Credit: workshop', 'quantity', '1', 'unit_price', '100.00', 'line_total', '100.00',
    'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '13.00')))) as id;
select workflow.issue_credit_note(tests.u('alice'), tests.corp('A1'), (select id from cn1));
select tests.logout();
select is((select balance from public.invoice_balances where invoice_id = (select id from inv2)), 113.00, 'the credit note reduced the invoice balance');
select is(pg_temp.bal(tests.corp('A1'), 'gst_collected'), -(156.00 + 26.00 - 13.00), 'GST/HST payable = tax on invoices minus tax on credit notes');
select is(pg_temp.bal(tests.corp('A1'), 'customer_credits'), 0.00, 'nothing left as an unapplied credit');
select is((select number_text from (select credit_note_number as number_text from public.credit_notes where id = (select id from cn1)) x), 'CN-0001', 'credit notes have their own sequence');

-- ── 4. void: reversal, time released; refused when the invoice has money against it ─────────────────────────────────────
select tests.login_as_service();
create temp table inv3 as select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c2')::uuid, 'issue_date', pg_temp.d(0) + 7, 'due_date', pg_temp.d(0) + 37, 'place_of_supply_province', 'ON',
  'subtotal', '50.00', 'tax_total', '6.50', 'total', '56.50',
  'lines', jsonb_build_array(jsonb_build_object('description', 'Mistake', 'quantity', '1', 'unit_price', '50.00', 'line_total', '50.00',
    'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '6.50')))) as id;
select workflow.issue_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv3));
select lives_ok($$select workflow.void_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv3), pg_temp.d(0) + 8, 'Issued by mistake')$$, 'an unpaid invoice can be voided');
select tests.logout();
select is((select status from public.invoices where id = (select id from inv3)), 'void', 'the invoice is void');
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('A1') and source_type = 'invoice' and kind = 'reversal'), 1, 'one reversing entry');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 113.00, 'receivable is the sum of the open invoice balances after the void');
select is((select sum(balance) from public.invoice_balances where corporation_id = tests.corp('A1')), 113.00, 'RECONCILIATION: ledger receivable = sum of open invoice balances');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance still sums to zero');

-- ── 4b. later allocation of an unapplied receipt and of an unapplied credit; combined reconciliation ─────────────────────
select tests.login_as_service();
select workflow.allocate_payment(tests.u('alice'), tests.corp('A1'), (select id from pay2), (select id from inv2), 100.00, pg_temp.d(0) + 9, md5('alloc1')::uuid);
select throws_ok($$select workflow.allocate_payment(tests.u('alice'), tests.corp('A1'), (select id from pay2), (select id from inv2), 100.00, pg_temp.d(0) + 9, md5('alloc2')::uuid)$$, '22023', null,
  'allocating more than the payment has left unapplied (or the invoice owes) is refused');
select lives_ok($$select workflow.allocate_payment(tests.u('alice'), tests.corp('A1'), (select id from pay2), (select id from inv2), 100.00, pg_temp.d(0) + 9, md5('alloc1')::uuid)$$, 'the same allocation request is an idempotent replay');
create temp table cn2 as select workflow.save_credit_note_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'invoice_id', (select id from inv1), 'issue_date', pg_temp.d(0) + 10, 'reason', 'Goodwill credit', 'subtotal', '50.00', 'tax_total', '6.50', 'total', '56.50',
  'lines', jsonb_build_array(jsonb_build_object('description', 'Goodwill', 'quantity', '1', 'unit_price', '50.00', 'line_total', '50.00', 'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '6.50')))) as id;
select workflow.issue_credit_note(tests.u('alice'), tests.corp('A1'), (select id from cn2));
select workflow.apply_credit_note(tests.u('alice'), tests.corp('A1'), (select id from cn2), (select id from inv2), 13.00, pg_temp.d(0) + 11, md5('apply1')::uuid);
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'unapplied_receipts'), -(select sum(unapplied) from public.payment_unapplied where corporation_id = tests.corp('A1')), 'RECONCILIATION: unapplied receipts (ledger) = sum of unapplied payment amounts');
select is(pg_temp.bal(tests.corp('A1'), 'customer_credits'), -(select sum(unapplied) from public.credit_note_unapplied where corporation_id = tests.corp('A1')), 'RECONCILIATION: customer credits (ledger) = sum of unapplied credit note amounts');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), (select sum(balance) from public.invoice_balances where corporation_id = tests.corp('A1')), 'RECONCILIATION: receivable (ledger) = sum of open invoice balances, after allocations and credits');
select is(-pg_temp.bal(tests.corp('A1'), 'gst_collected'),
  (select coalesce(sum(tax_total), 0) from public.invoices where corporation_id = tests.corp('A1') and status = 'issued') - (select coalesce(sum(tax_total), 0) from public.credit_notes where corporation_id = tests.corp('A1') and status = 'issued'),
  'RECONCILIATION: GST/HST collected (ledger) = tax on issued invoices minus tax on credit notes');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero after every workflow');

-- ── 5. roles, tenants, periods ────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.save_invoice_draft(tests.u('erin'), tests.corp('A1'), null, jsonb_build_object('client_id', md5('c1')::uuid,
  'issue_date', current_date, 'due_date', current_date, 'subtotal', '0', 'tax_total', '0', 'total', '0', 'lines', '[]'::jsonb))$$, '42501', null, 'a Viewer cannot create an invoice');
select throws_ok($$select workflow.void_invoice(tests.u('dave'), tests.corp('A1'), (select id from inv2), current_date, 'bookkeeper tries')$$, '42501', null,
  'a Bookkeeper cannot void (invoice.void is Owner, Admin, Accountant)');
select lives_ok($$select workflow.mark_invoice_sent(tests.u('dave'), tests.corp('A1'), (select id from inv2))$$, 'a Bookkeeper can mark an invoice sent');
select throws_ok($$select workflow.mark_invoice_sent(tests.u('alice'), tests.corp('A2'), (select id from inv2))$$, 'P0002', null,
  'an invoice id from another corporation is not found when addressed through this corporation');
select throws_ok($$select workflow.issue_invoice(tests.u('heidi'), tests.corp('A1'), (select id from inv2))$$, 'P0002', null, 'a member of another workspace sees nothing');

-- a locked period refuses posting and source edits
select workflow.lock_period(tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3)), 'test lock');
select throws_ok($$select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c2')::uuid, 'issue_date', pg_temp.d(3), 'due_date', pg_temp.d(3) + 30, 'place_of_supply_province', 'ON',
  'subtotal', '10.00', 'tax_total', '1.30', 'total', '11.30', 'lines', jsonb_build_array(jsonb_build_object('description', 'x', 'quantity', '1',
  'unit_price', '10.00', 'line_total', '10.00', 'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '1.30'))))$$, 'NL010', null,
  'a draft cannot be dated in a locked period');
select throws_ok($$select workflow.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object(
  'client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid, 'payment_date', pg_temp.d(3), 'amount', '5.00', 'method', 'cash',
  'client_request_id', md5('p-locked')::uuid))$$, 'NL010', null, 'a payment cannot be dated in a locked period');
select tests.logout();
select is((select count(*)::int from public.payments where client_request_id = md5('p-locked')::uuid), 0, 'and the refused payment left nothing behind (atomic)');

-- 6. locked month: void is refused, but money can still be applied to an invoice dated in it (Review 17)
select tests.login_as_service();
create temp table inv6 as select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object(
  'client_id', md5('c2')::uuid, 'issue_date', pg_temp.d(2), 'due_date', pg_temp.d(2) + 30, 'place_of_supply_province', 'ON', 'subtotal', '40.00', 'tax_total', '5.20', 'total', '45.20',
  'lines', jsonb_build_array(jsonb_build_object('description', 'Locked month', 'quantity', '1', 'unit_price', '40.00', 'line_total', '40.00', 'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '5.20')))) as id;
select workflow.issue_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv6));
select workflow.lock_period(tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(2)), 'month end');
select throws_ok($$select workflow.void_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv6), pg_temp.d(4), 'void in a locked month')$$, 'NL010', null, 'an invoice in a locked month cannot be voided (issue a credit note)');
select lives_ok($$select workflow.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object('client_id', md5('c2')::uuid, 'bank_account_id', md5('b1')::uuid, 'payment_date', pg_temp.d(4), 'amount', '45.20', 'method', 'etransfer',
  'client_request_id', md5('p-locked-inv')::uuid, 'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from inv6), 'amount', '45.20'))))$$, 'a payment dated in an open month can be applied to an invoice dated in a locked month');
select tests.logout();
select is((select balance from public.invoice_balances where invoice_id = (select id from inv6)), 0.00, 'and the invoice is paid');
select * from finish();
rollback;
