-- Phase 4 follow-up: payment void, write-off (R5), refund of unapplied money. Each flow is followed by the sub-ledger
-- reconciliations, not only the existing ones.
begin;
select no_plan();
select tests.build_world();

create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.bal(p_corp uuid, p_key text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corp and a.system_key = p_key $$;
create function pg_temp.period_of(p_corp uuid, p_date date) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = p_corp and p_date between period_start and period_end $$;
create function pg_temp.new_invoice(p_corp uuid, p_client uuid, p_date date, p_net numeric, p_req uuid) returns uuid language plpgsql as $$
declare v_id uuid; v_tax numeric := round(p_net * 0.13, 2);
begin
  v_id := workflow.save_invoice_draft(tests.u('alice'), p_corp, null, jsonb_build_object('client_id', p_client, 'issue_date', p_date, 'due_date', p_date + 30,
    'place_of_supply_province', 'ON', 'subtotal', p_net::text, 'tax_total', v_tax::text, 'total', (p_net + v_tax)::text, 'client_request_id', p_req,
    'lines', jsonb_build_array(jsonb_build_object('description', 'Consulting', 'quantity', '1', 'unit_price', p_net::text, 'line_total', p_net::text,
      'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', v_tax::text))));
  perform tests.issue_invoice(tests.u('alice'), p_corp, v_id);
  return v_id;
end $$;
-- the three new workflows, with the same lines the API builds (packages/domain)
create function pg_temp.void_payment(p_actor uuid, p_pay uuid, p_date date, p_reason text) returns uuid language sql as $$
  select workflow.void_payment(p_actor, tests.corp('A1'), p_pay, p_date, p_reason) $$;
create function pg_temp.write_off(p_actor uuid, p_inv uuid, p_amount numeric, p_date date, p_req uuid) returns uuid language sql as $$
  select workflow.write_off_invoice(p_actor, tests.corp('A1'), p_inv, p_amount, p_date, 'Client is not responding', p_req,
    jsonb_build_array(jsonb_build_object('system_key', 'bad_debt', 'debit', p_amount), jsonb_build_object('system_key', 'ar', 'credit', p_amount))) $$;
create function pg_temp.refund(p_actor uuid, p_payload jsonb) returns uuid language sql as $$
  select workflow.refund_unapplied(p_actor, tests.corp('A1'), p_payload,
    jsonb_build_array(jsonb_build_object('system_key', case when p_payload ? 'payment_id' and p_payload ->> 'payment_id' is not null then 'unapplied_receipts' else 'customer_credits' end,
                                         'debit', (p_payload ->> 'amount')::numeric),
                      jsonb_build_object('system_key', 'bank:' || (p_payload ->> 'bank_account_id'), 'credit', (p_payload ->> 'amount')::numeric))) $$;
grant execute on function pg_temp.d(integer), pg_temp.bal(uuid, text), pg_temp.period_of(uuid, date), pg_temp.new_invoice(uuid, uuid, date, numeric, uuid),
  pg_temp.void_payment(uuid, uuid, date, text), pg_temp.write_off(uuid, uuid, numeric, date, uuid), pg_temp.refund(uuid, jsonb) to public;

insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.clients (id, corporation_id, name, province_for_tax) values (md5('c1')::uuid, tests.corp('A1'), 'Client One', 'ON');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing'),
  (md5('card1')::uuid, tests.corp('A1'), 'Visa', 'credit_card');

select tests.login_as_service();
create temp table ia as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 100.00, md5('ia')::uuid) as id;   -- 113.00
create temp table ib as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 200.00, md5('ib')::uuid) as id;   -- 226.00
create temp table ic as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 50.00, md5('ic')::uuid) as id;    -- 56.50
-- P1: 500.00 received, 113.00 allocated at receipt, 387.00 unapplied; then 100.00 allocated later to invoice B
create temp table p1 as select tests.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object('client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid,
  'payment_date', pg_temp.d(0) + 1, 'amount', '500.00', 'method', 'etransfer', 'client_request_id', md5('p1')::uuid,
  'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from ia), 'amount', '113.00')))) as id;
select tests.allocate_payment(tests.u('alice'), tests.corp('A1'), (select id from p1), (select id from ib), 100.00, pg_temp.d(0) + 2, md5('p1a')::uuid);
select tests.logout();
select is((select unapplied from public.payment_unapplied where payment_id = (select id from p1)), 287.00, 'P1 has 287.00 unapplied after 113.00 + 100.00 were applied');

-- ── 1. refund of an unapplied receipt ───────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p1), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '287.01', 'method', 'etransfer', 'client_request_id', md5('r-over')::uuid))$$, '22023', null, 'a refund larger than the unapplied amount is refused');
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p1), 'bank_account_id', md5('card1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '10.00', 'method', 'card', 'client_request_id', md5('r-card')::uuid))$$, '22023', null, 'a refund cannot be paid from a credit card');
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p1), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) - 5,
  'amount', '10.00', 'method', 'etransfer', 'client_request_id', md5('r-early')::uuid))$$, '22023', null, 'a refund cannot be dated before the payment');
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p1), 'credit_note_id', (select id from p1), 'bank_account_id', md5('b1')::uuid,
  'refund_date', pg_temp.d(0) + 3, 'amount', '10.00', 'method', 'etransfer', 'client_request_id', md5('r-both')::uuid))$$, '22023', null, 'a refund names a payment or a credit note, not both');
create temp table r1 as select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p1), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '87.00', 'method', 'etransfer', 'client_request_id', md5('r1')::uuid)) as id;
select is(pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p1), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '87.00', 'method', 'etransfer', 'client_request_id', md5('r1')::uuid)), (select id from r1), 'the same client request id returns the same refund (idempotent)');
select throws_ok($$select pg_temp.refund(tests.u('dave'), jsonb_build_object('payment_id', (select id from p1), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '1.00', 'method', 'etransfer', 'client_request_id', md5('r-dave')::uuid))$$, '42501', null, 'a bookkeeper cannot refund (invoice.void is not theirs)');
select tests.logout();
select is((select unapplied from public.payment_unapplied where payment_id = (select id from p1)), 200.00, 'the refund lowered the unapplied amount to 200.00');
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('A1') and source_type = 'refund'), 1, 'the refund posted once');
select is(pg_temp.bal(tests.corp('A1'), 'unapplied_receipts'), -200.00, 'RECONCILIATION: unapplied receipts in the ledger equal the sub-ledger after a refund');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero');

-- ── 2. a payment with a refund cannot be voided; one without can ────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select pg_temp.void_payment(tests.u('alice'), (select id from p1), pg_temp.d(0) + 4, 'entered by mistake')$$, '22023', null, 'a payment that was partly refunded cannot be voided');
-- P2: 150.00 received, 50.00 allocated to invoice B at receipt, 30.00 more allocated later; 70.00 unapplied
create temp table p2 as select tests.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object('client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid,
  'payment_date', pg_temp.d(0) + 4, 'amount', '150.00', 'method', 'cheque', 'client_request_id', md5('p2')::uuid,
  'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from ib), 'amount', '50.00')))) as id;
select tests.allocate_payment(tests.u('alice'), tests.corp('A1'), (select id from p2), (select id from ib), 30.00, pg_temp.d(0) + 5, md5('p2a')::uuid);
select tests.logout();
select is((select balance from public.invoice_balances where invoice_id = (select id from ib)), 46.00, 'invoice B: 226.00 less 100.00, 50.00 and 30.00 = 46.00');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 46.00 + 56.50, 'receivable = open invoice balances before the void');

select tests.login_as_service();
select throws_ok($$select pg_temp.void_payment(tests.u('alice'), (select id from p2), pg_temp.d(0) + 4, 'too early')$$, '22023', null, 'the void date cannot be before the latest allocation');
select throws_ok($$select pg_temp.void_payment(tests.u('alice'), (select id from p2), pg_temp.d(0) + 6, 'bad')$$, '22023', null, 'a void needs a reason of at least 5 characters');
select throws_ok($$select pg_temp.void_payment(tests.u('dave'), (select id from p2), pg_temp.d(0) + 6, 'entered by mistake')$$, '42501', null, 'a bookkeeper cannot void a payment');
select throws_ok($$select pg_temp.void_payment(tests.u('bob'), (select id from p2), pg_temp.d(0) + 6, 'entered by mistake')$$, 'P0002', null, 'another workspace cannot void this payment (it does not even see it)');
create temp table v2 as select pg_temp.void_payment(tests.u('alice'), (select id from p2), pg_temp.d(0) + 6, 'Cheque bounced') as id;
select is(pg_temp.void_payment(tests.u('alice'), (select id from p2), pg_temp.d(0) + 6, 'Cheque bounced'), (select id from v2), 'voiding again is an idempotent replay');
select tests.logout();
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('A1') and source_type in ('payment', 'payment_allocation') and kind = 'reversal'), 2,
  'the void reversed the receipt entry and the one later allocation entry');
select is((select balance from public.invoice_balances where invoice_id = (select id from ib)), 126.00, 'invoice B is back to 126.00 (226.00 less P1''s 100.00)');
select is((select derived_status from public.invoice_balances where invoice_id = (select id from ib)), 'partially_paid', 'and is partially paid again');
select is((select unapplied from public.payment_unapplied where payment_id = (select id from p2)), 0.00, 'a voided payment has nothing unapplied');
select is((select count(*)::int from public.live_payment_allocations where payment_id = (select id from p2)), 0, 'its allocations no longer count');
select is((select count(*)::int from public.payment_allocations where payment_id = (select id from p2)), 2, 'but the allocation rows and the payment stay as history');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 126.00 + 56.50, 'RECONCILIATION: receivable equals the open invoice balances after a void');
select is(pg_temp.bal(tests.corp('A1'), 'unapplied_receipts'), -200.00, 'RECONCILIATION: unapplied receipts equal the sub-ledger after a void');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero');
select throws_ok($$set local role nl_workflow; delete from public.payments where id = (select id from p2)$$, '42501', null, 'a payment is never deleted');
reset role;
select tests.login_as_service();
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from p2), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 7,
  'amount', '1.00', 'method', 'etransfer', 'client_request_id', md5('r-voided')::uuid))$$, '22023', null, 'a voided payment cannot be refunded');
-- an invoice whose only payment was voided can be voided
create temp table p3 as select tests.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object('client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid,
  'payment_date', pg_temp.d(0) + 4, 'amount', '56.50', 'method', 'cheque', 'client_request_id', md5('p3')::uuid,
  'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from ic), 'amount', '56.50')))) as id;
select throws_ok($$select workflow.void_invoice(tests.u('alice'), tests.corp('A1'), (select id from ic), pg_temp.d(0) + 8, 'void while paid')$$, '22023', null, 'an invoice with a live payment cannot be voided');
select pg_temp.void_payment(tests.u('alice'), (select id from p3), pg_temp.d(0) + 6, 'Payment was made twice');
select lives_ok($$select workflow.void_invoice(tests.u('alice'), tests.corp('A1'), (select id from ic), pg_temp.d(0) + 8, 'Engagement cancelled')$$, 'once the payment is voided the invoice can be voided');
select tests.logout();

-- ── 3. write-off (R5) ───────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select pg_temp.write_off(tests.u('alice'), (select id from ib), 126.01, pg_temp.d(0) + 9, md5('w-over')::uuid)$$, '22023', null, 'a write-off larger than the balance is refused');
select throws_ok($$select pg_temp.write_off(tests.u('alice'), (select id from ib), 10.00, pg_temp.d(0) - 5, md5('w-early')::uuid)$$, '22023', null, 'a write-off cannot be dated before the invoice');
select throws_ok($$select pg_temp.write_off(tests.u('dave'), (select id from ib), 10.00, pg_temp.d(0) + 9, md5('w-dave')::uuid)$$, '42501', null, 'a bookkeeper cannot write off');
select throws_ok($$select pg_temp.write_off(tests.u('alice'), (select id from ic), 1.00, pg_temp.d(0) + 9, md5('w-void')::uuid)$$, '22023', null, 'a voided invoice cannot be written off');
create temp table w1 as select pg_temp.write_off(tests.u('alice'), (select id from ib), 100.00, pg_temp.d(0) + 9, md5('w1')::uuid) as id;
select is(pg_temp.write_off(tests.u('alice'), (select id from ib), 100.00, pg_temp.d(0) + 9, md5('w1')::uuid), (select id from w1), 'the same client request id returns the same write-off (idempotent)');
select tests.logout();
select is((select balance from public.invoice_balances where invoice_id = (select id from ib)), 26.00, 'a partial write-off leaves 26.00');
select is((select derived_status from public.invoice_balances where invoice_id = (select id from ib)), 'partially_paid', 'and the invoice is still open');
select is(pg_temp.bal(tests.corp('A1'), 'bad_debt'), 100.00, 'the write-off is a bad debt expense (a debit)');
select is((select review_status from public.invoice_write_offs where id = (select id from w1)), 'review_required', 'a write-off is always flagged for review');
select is(pg_temp.bal(tests.corp('A1'), 'gst_collected'), -(13.00 + 26.00), 'no GST/HST adjustment was computed: the tax liability is untouched (invoices A and B; C was voided)');
select tests.login_as_service();
create temp table w2 as select pg_temp.write_off(tests.u('alice'), (select id from ib), 26.00, pg_temp.d(0) + 9, md5('w2')::uuid) as id;
select tests.logout();
select is((select derived_status from public.invoice_balances where invoice_id = (select id from ib)), 'written_off', 'a fully written-off invoice is "written off", not "paid"');
select is(pg_temp.bal(tests.corp('A1'), 'ar'), 0.00, 'RECONCILIATION: receivable equals the open invoice balances after write-offs');
select is((select coalesce(sum(balance), 0) from public.invoice_balances where corporation_id = tests.corp('A1')), 0.00, 'and the sub-ledger agrees');
select tests.login_as_service();
select throws_ok($$select workflow.void_invoice(tests.u('alice'), tests.corp('A1'), (select id from ib), pg_temp.d(0) + 10, 'void after write-off')$$, '22023', null, 'an invoice with a write-off cannot be voided');
select throws_ok($$select workflow.review_write_off(tests.u('alice'), tests.corp('A1'), (select id from w1))$$, '42501', null, 'the owner cannot clear the accountant review (expense.review is the accountant''s)');
select lives_ok($$select workflow.review_write_off(tests.u('frank'), tests.corp('A1'), (select id from w1))$$, 'the accountant marks a write-off reviewed');
select tests.logout();
select is((select review_status from public.invoice_write_offs where id = (select id from w1)), 'reviewed', 'and it shows reviewed');
select throws_ok($$set local role nl_workflow; update public.invoice_write_offs set amount = 1 where id = (select id from w1)$$, '42501', null, 'a write-off cannot be edited');
reset role;
select throws_ok($$set local role nl_workflow; delete from public.invoice_write_offs where id = (select id from w1)$$, '42501', null, 'a write-off cannot be deleted');
reset role;
select throws_ok($$set local role nl_workflow; update public.refunds set amount = 1 where id = (select id from r1)$$, '42501', null, 'a refund cannot be edited');
reset role;
select throws_ok($$set local role authenticated; insert into public.refunds (corporation_id, client_id, bank_account_id, refund_date, amount, method, client_request_id, payment_id)
  values (tests.corp('A1'), md5('c1')::uuid, md5('b1')::uuid, current_date, 1, 'cash', gen_random_uuid(), (select id from p1))$$, '42501', null, 'authenticated cannot write refunds through the Data API');
reset role;

-- ── 4. a refund of an unapplied credit note ─────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table icn as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 100.00, md5('icn')::uuid) as id;    -- 113.00
create temp table cn1 as select workflow.save_credit_note_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('invoice_id', (select id from icn), 'issue_date', pg_temp.d(0) + 1,
  'reason', 'Service not delivered', 'subtotal', '100.00', 'tax_total', '13.00', 'total', '113.00', 'client_request_id', md5('cn1')::uuid,
  'lines', jsonb_build_array(jsonb_build_object('description', 'Credit', 'quantity', '1', 'unit_price', '100.00', 'line_total', '100.00', 'tax_code', 'gst_hst', 'tax_rate', '13',
    'tax_amount', '13.00')))) as id;
select tests.issue_credit_note(tests.u('alice'), tests.corp('A1'), (select id from cn1));
select tests.logout();
select is((select unapplied from public.credit_note_unapplied where credit_note_id = (select id from cn1)), 0.00, 'a credit note applied in full to its invoice has nothing unapplied');
select tests.login_as_service();
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('credit_note_id', (select id from cn1), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '1.00', 'method', 'etransfer', 'client_request_id', md5('r-cn-none')::uuid))$$, '22023', null, 'nothing unapplied means nothing to refund');
select tests.logout();

-- a credit note on a PAID invoice is held as a customer credit; a partial refund of it succeeds and the reconciliation is non-zero
select tests.login_as_service();
create temp table ipd as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 100.00, md5('ipd')::uuid) as id;   -- 113.00
select tests.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object('client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid,
  'payment_date', pg_temp.d(0) + 1, 'amount', '113.00', 'method', 'cheque', 'client_request_id', md5('ppd')::uuid,
  'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from ipd), 'amount', '113.00'))));
create temp table cn2 as select workflow.save_credit_note_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('invoice_id', (select id from ipd), 'issue_date', pg_temp.d(0) + 2,
  'reason', 'Goodwill credit', 'subtotal', '50.00', 'tax_total', '6.50', 'total', '56.50', 'client_request_id', md5('cn2')::uuid,
  'lines', jsonb_build_array(jsonb_build_object('description', 'Credit', 'quantity', '1', 'unit_price', '50.00', 'line_total', '50.00', 'tax_code', 'gst_hst', 'tax_rate', '13',
    'tax_amount', '6.50')))) as id;
select tests.issue_credit_note(tests.u('alice'), tests.corp('A1'), (select id from cn2));
select tests.logout();
select is((select unapplied from public.credit_note_unapplied where credit_note_id = (select id from cn2)), 56.50, 'a credit note on a paid invoice is held as 56.50 of customer credit');
select tests.login_as_service();
create temp table r2 as select pg_temp.refund(tests.u('alice'), jsonb_build_object('credit_note_id', (select id from cn2), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '20.00', 'method', 'etransfer', 'client_request_id', md5('r2')::uuid)) as id;
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('credit_note_id', (select id from cn2), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 3,
  'amount', '36.51', 'method', 'etransfer', 'client_request_id', md5('r2-over')::uuid))$$, '22023', null, 'a credit-note refund larger than what is held is refused');
select tests.logout();
select is((select unapplied from public.credit_note_unapplied where credit_note_id = (select id from cn2)), 36.50, 'the refund lowered the held credit to 36.50');
select is(pg_temp.bal(tests.corp('A1'), 'customer_credits'), -36.50, 'RECONCILIATION (non-zero): customer credits in the ledger equal the sub-ledger after a credit-note refund');

-- a credit note larger than the balance is refused once the invoice has a write-off
select tests.login_as_service();
create temp table iwc as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 100.00, md5('iwc')::uuid) as id;
select pg_temp.write_off(tests.u('alice'), (select id from iwc), 100.00, pg_temp.d(0) + 3, md5('w-iwc')::uuid);   -- balance now 13.00
create temp table cn3 as select workflow.save_credit_note_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('invoice_id', (select id from iwc), 'issue_date', pg_temp.d(0) + 4,
  'reason', 'Too large', 'subtotal', '50.00', 'tax_total', '6.50', 'total', '56.50', 'client_request_id', md5('cn3')::uuid,
  'lines', jsonb_build_array(jsonb_build_object('description', 'Credit', 'quantity', '1', 'unit_price', '50.00', 'line_total', '50.00', 'tax_code', 'gst_hst', 'tax_rate', '13',
    'tax_amount', '6.50')))) as id;
select throws_ok($$select tests.issue_credit_note(tests.u('alice'), tests.corp('A1'), (select id from cn3))$$, '22023', null, 'a credit note larger than the balance is refused when the invoice has a write-off');
select tests.logout();

select is(pg_temp.bal(tests.corp('A1'), 'customer_credits'), -(select coalesce(sum(unapplied), 0) from public.credit_note_unapplied where corporation_id = tests.corp('A1')),
  'RECONCILIATION: customer credits in the ledger equal the credit-note sub-ledger');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero at the end');

-- ── 5. a locked period refuses all three ────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table ilk as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 40.00, md5('ilk')::uuid) as id;
create temp table ilk2 as select pg_temp.new_invoice(tests.corp('A1'), md5('c1')::uuid, pg_temp.d(0), 20.00, md5('ilk2')::uuid) as id;
create temp table plk as select tests.record_payment(tests.u('alice'), tests.corp('A1'), jsonb_build_object('client_id', md5('c1')::uuid, 'bank_account_id', md5('b1')::uuid,
  'payment_date', pg_temp.d(0) + 1, 'amount', '100.00', 'method', 'cheque', 'client_request_id', md5('plk')::uuid,
  'allocations', jsonb_build_array(jsonb_build_object('invoice_id', (select id from ilk), 'amount', '45.20')))) as id;
select workflow.lock_period(tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0)), 'month end');
select throws_ok($$select pg_temp.void_payment(tests.u('alice'), (select id from plk), pg_temp.d(1) + 1, 'locked month void')$$, 'NL010', null, 'a payment in a locked month cannot be voided');
select throws_ok($$select pg_temp.write_off(tests.u('alice'), (select id from ilk2), 1.00, pg_temp.d(0) + 5, md5('w-lock')::uuid)$$, 'NL010', null, 'a write-off cannot be dated in a locked month');
select throws_ok($$select pg_temp.refund(tests.u('alice'), jsonb_build_object('payment_id', (select id from plk), 'bank_account_id', md5('b1')::uuid, 'refund_date', pg_temp.d(0) + 5,
  'amount', '1.00', 'method', 'etransfer', 'client_request_id', md5('r-lock')::uuid))$$, 'NL010', null, 'a refund cannot be dated in a locked month');
select tests.logout();
select is((select count(*)::int from public.refunds where client_request_id = md5('r-lock')::uuid), 0, 'and the refused refund left nothing behind (atomic)');

-- ── 6. tenant isolation ─────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.refunds where corporation_id = tests.corp('A1')), 0, 'another workspace sees no refunds');
select is((select count(*)::int from public.invoice_write_offs where corporation_id = tests.corp('A1')), 0, 'and no write-offs');
select tests.logout();
select tests.login_as(tests.u('erin'));
select cmp_ok((select count(*) from public.refunds where corporation_id = tests.corp('A1')), '>=', 1::bigint, 'a Viewer reads the refunds of their corporation');
select tests.logout();
select * from finish();
rollback;
