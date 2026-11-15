-- Phase 5: GST/HST periods, attribution, worksheet figures, filing (R13), locking, late corrections, Quick Method, payments (R13b).
-- The corporation's fiscal year is chosen so that two quarters are complete and inside its current fiscal year whatever day this runs.
begin;
select no_plan();
select tests.build_world();

-- a fiscal year that ends 5 months from now: it started 7 months ago, so quarters 1 and 2 are complete and quarter 3 is current
create temp table cfg as select
  (((extract(month from current_date)::int + 4) % 12) + 1) as fye_month,
  case ((extract(month from current_date)::int + 4) % 12) + 1 when 2 then 28 when 4 then 30 when 6 then 30 when 9 then 30 when 11 then 30 else 31 end as fye_day;
insert into public.corporations (id, workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day)
  select tests.corp('P5'), tests.ws('A'), 'P5 Corp', fye_month, fye_day from cfg;
insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
  select wm.workspace_id, tests.corp('P5'), wm.user_id, wm.id, wm.role from public.workspace_members wm where wm.workspace_id = tests.ws('A') and wm.user_id = tests.u('dave');
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('P5'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.clients (id, corporation_id, name, province_for_tax) values (md5('p5c1')::uuid, tests.corp('P5'), 'Client One', 'ON');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('p5b1')::uuid, tests.corp('P5'), 'Chequing', 'chequing');

create temp table qs as select
  (select start_date from ledger.fiscal_years where corporation_id = tests.corp('P5') and current_date between start_date and end_date) as q1,
  (select start_date + interval '3 months' from ledger.fiscal_years where corporation_id = tests.corp('P5') and current_date between start_date and end_date)::date as q2,
  (select start_date + interval '6 months' from ledger.fiscal_years where corporation_id = tests.corp('P5') and current_date between start_date and end_date)::date as q3;
grant select on qs to public;
select ok((select q1 < q2 and q2 < q3 and q3 <= current_date from qs), 'test set-up: quarters 1 and 2 are complete, quarter 3 has started');

create function pg_temp.bal(p_corp uuid, p_key text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corp and a.system_key = p_key $$;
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
create function pg_temp.cat(p_corp uuid) returns uuid language sql security definer as $$ select id from public.expense_categories where corporation_id = p_corp and name = 'Office supplies' $$;
create function pg_temp.new_expense(p_corp uuid, p_bank uuid, p_date date, p_req text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := workflow.save_expense_draft(tests.u('alice'), p_corp, null, jsonb_build_object('client_request_id', md5(p_req)::uuid, 'expense_date', p_date, 'description', p_req,
    'category_id', pg_temp.cat(p_corp),
    'amount_before_tax', '100.00', 'tax_amount', '13.00', 'total_amount', '113.00', 'tax_code', 'gst_hst', 'expense_amount', '100.00', 'itc_amount', '13.00',
    'personal_amount', '0.00', 'paid_by_type', 'bank_account', 'paid_by_bank_account_id', p_bank));
  perform tests.post_expense(tests.u('alice'), p_corp, v_id);
  return v_id;
end $$;
-- the lines packages/domain buildGstHstFiling returns, mirrored (signs flip for refunds)
create function pg_temp.lines(x numeric, y numeric, quick boolean, r numeric) returns jsonb language plpgsql as $$
declare v jsonb := '[]'::jsonb;
  procedure_add jsonb;
begin
  if x <> 0 then v := v || jsonb_build_array(case when x > 0 then jsonb_build_object('system_key', 'gst_collected', 'debit', x) else jsonb_build_object('system_key', 'gst_collected', 'credit', -x) end); end if;
  if y <> 0 then v := v || jsonb_build_array(case when y > 0 then jsonb_build_object('system_key', 'itc_receivable', 'credit', y) else jsonb_build_object('system_key', 'itc_receivable', 'debit', -y) end); end if;
  if quick then
    if x - r <> 0 then v := v || jsonb_build_array(case when x - r > 0 then jsonb_build_object('system_key', 'quick_method_income', 'credit', x - r) else jsonb_build_object('system_key', 'quick_method_income', 'debit', r - x) end); end if;
    if r - y <> 0 then v := v || jsonb_build_array(case when r - y > 0 then jsonb_build_object('system_key', 'gst_net_payable', 'credit', r - y) else jsonb_build_object('system_key', 'gst_net_payable', 'debit', y - r) end); end if;
  else
    if x - y <> 0 then v := v || jsonb_build_array(case when x - y > 0 then jsonb_build_object('system_key', 'gst_net_payable', 'credit', x - y) else jsonb_build_object('system_key', 'gst_net_payable', 'debit', y - x) end); end if;
  end if;
  return v;
end $$;
create function pg_temp.period_of(p_corp uuid, p_date date) returns uuid language sql security definer as $$
  select id from public.gst_hst_periods where corporation_id = p_corp and p_date between period_start and period_end $$;
create function pg_temp.fp(p_corp uuid, p_date date) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = p_corp and p_date between period_start and period_end $$;
create function pg_temp.figs(p_corp uuid, p_period uuid) returns jsonb language sql security definer as $$ select ledger.gst_hst_figures(p_corp, p_period) $$;
create function pg_temp.file(p_actor uuid, p_corp uuid, p_period uuid, p_req text, p_on date, p_method text, p_r numeric default null) returns uuid language plpgsql as $$
declare f jsonb := pg_temp.figs(p_corp, p_period); x numeric := (f ->> 'tax_collected')::numeric; y numeric := (f ->> 'itc_claimed')::numeric;
begin
  return workflow.file_gst_hst_period(p_actor, p_corp, p_period, md5(p_req)::uuid, p_on, 'CONF-1',
    jsonb_build_object('tax_collected', x, 'itc_claimed', y), p_method, p_r, null, (f ->> 'sales_total')::numeric, '{}'::jsonb, '[]'::jsonb,
    pg_temp.lines(x, y, p_method = 'quick', coalesce(p_r, 0)));
end $$;
grant execute on function pg_temp.cat(uuid), pg_temp.bal(uuid, text), pg_temp.new_invoice(uuid, uuid, date, numeric, uuid), pg_temp.new_expense(uuid, uuid, date, text),
  pg_temp.lines(numeric, numeric, boolean, numeric), pg_temp.period_of(uuid, date), pg_temp.fp(uuid, date), pg_temp.figs(uuid, uuid),
  pg_temp.file(uuid, uuid, uuid, text, date, text, numeric) to public;

-- ── 1. period boundaries: monthly, quarterly, annual, a non-calendar year, a leap year, a registration that starts mid-period ──
insert into public.corporations (id, workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day) values
  (tests.corp('M1'), tests.ws('A'), 'Monthly', 12, 31), (tests.corp('Q1'), tests.ws('A'), 'Quarterly March', 3, 31),
  (tests.corp('Y1'), tests.ws('A'), 'Annual March', 3, 31), (tests.corp('R1'), tests.ws('A'), 'Mid-period', 12, 31);
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from) values
  (tests.ws('A'), tests.corp('M1'), true, '123456789RT0001', 'monthly', date '2020-01-01'),
  (tests.ws('A'), tests.corp('Q1'), true, '123456789RT0001', 'quarterly', date '2020-01-01'),
  (tests.ws('A'), tests.corp('Y1'), true, '123456789RT0001', 'annual', date '2020-01-01'),
  (tests.ws('A'), tests.corp('R1'), true, '123456789RT0001', 'quarterly', date '2026-05-15');
select results_eq($$select period_start, period_end, due_date from private.gst_period_bounds(tests.corp('M1'), date '2026-02-10')$$,
  $$values (date '2026-02-01', date '2026-02-28', date '2026-03-31')$$, 'monthly filer: February runs to the 28th and is due at the end of the next month');
select results_eq($$select period_start, period_end, due_date from private.gst_period_bounds(tests.corp('M1'), date '2024-02-10')$$,
  $$values (date '2024-02-01', date '2024-02-29', date '2024-03-31')$$, 'monthly filer in a leap year: February runs to the 29th');
select results_eq($$select period_start, period_end, due_date from private.gst_period_bounds(tests.corp('M1'), date '2026-12-31')$$,
  $$values (date '2026-12-01', date '2026-12-31', date '2027-01-31')$$, 'monthly filer: December is due in January of the next year');
select results_eq($$select period_start, period_end, due_date from private.gst_period_bounds(tests.corp('Q1'), date '2026-05-10')$$,
  $$values (date '2026-04-01', date '2026-06-30', date '2026-07-31')$$, 'quarterly filer with a March year end: April to June, due 31 July');
select results_eq($$select period_start, period_end, due_date from private.gst_period_bounds(tests.corp('Q1'), date '2026-03-31')$$,
  $$values (date '2026-01-01', date '2026-03-31', date '2026-04-30')$$, 'quarterly filer: the last day of the fiscal year belongs to the last quarter');
select results_eq($$select period_start, period_end, due_date from private.gst_period_bounds(tests.corp('Y1'), date '2026-05-10')$$,
  $$values (date '2026-04-01', date '2027-03-31', date '2027-06-30')$$, 'annual filer: the fiscal year, due three months after it ends');
select results_eq($$select period_start, period_end from private.gst_period_bounds(tests.corp('R1'), date '2026-06-01')$$,
  $$values (date '2026-05-15', date '2026-06-30')$$, 'a registration that starts mid-quarter: the first period starts on the registration date');
select is((select count(*)::int from private.gst_period_bounds(tests.corp('R1'), date '2026-05-14')), 0, 'no period exists before the registration');
select is((select count(*)::int from private.gst_period_bounds(tests.corp('A2'), date '2026-05-14')), 0, 'an unregistered corporation has no periods');

-- ── 2. posting stamps the period; figures come from the ledger ────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table i1 as select pg_temp.new_invoice(tests.corp('P5'), md5('p5c1')::uuid, (select q1 + 10 from qs), 100.00, md5('i1')::uuid) as id;   -- tax 13.00
create temp table i2 as select pg_temp.new_invoice(tests.corp('P5'), md5('p5c1')::uuid, (select q1 + 20 from qs), 200.00, md5('i2')::uuid) as id;   -- tax 26.00
create temp table e1 as select pg_temp.new_expense(tests.corp('P5'), md5('p5b1')::uuid, (select q1 + 15 from qs), 'e1') as id;                    -- ITC 13.00
create temp table i3 as select pg_temp.new_invoice(tests.corp('P5'), md5('p5c1')::uuid, (select q2 + 10 from qs), 300.00, md5('i3')::uuid) as id;   -- tax 39.00
select tests.logout();
select is((select count(*)::int from public.gst_hst_periods where corporation_id = tests.corp('P5')), 2, 'a period row was created for each quarter that had a tax-coded posting');
select is((select frequency from public.gst_hst_periods where id = pg_temp.period_of(tests.corp('P5'), (select q1 from qs))), 'quarterly', 'the period carries the registration frequency');
select is((select period_start from public.gst_hst_periods where id = pg_temp.period_of(tests.corp('P5'), (select q1 + 5 from qs))), (select q1 from qs), 'quarter 1 starts at the fiscal year start');
select is((select count(*)::int from ledger.journal_lines l where l.corporation_id = tests.corp('P5') and l.tax_code is not null and l.gst_hst_period_id is null), 0,
  'every tax-coded line is stamped with its period');
select is(((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)))) ->> 'tax_collected')::numeric, 39.00, 'worksheet: tax collected in quarter 1 = 13.00 + 26.00');
select is(((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)))) ->> 'itc_claimed')::numeric, 13.00, 'worksheet: input tax credits in quarter 1 = 13.00');
select is(((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)))) ->> 'sales_total')::numeric, 300.00, 'worksheet: sales (tax excluded) in quarter 1 = 300.00');
select is(((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q2 from qs)))) ->> 'tax_collected')::numeric, 39.00, 'worksheet: quarter 2 sees only its own invoice');
select is((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q2 from qs))) ->> 'restricted_input_tax')::numeric, 0.00, 'restricted input tax is zero when every credit was claimed');
select is(pg_temp.bal(tests.corp('P5'), 'gst_collected'), -78.00, 'RECONCILIATION: GST/HST collected in the ledger = invoices (13 + 26 + 39)');
select is(pg_temp.bal(tests.corp('P5'), 'itc_receivable'), 13.00, 'RECONCILIATION: ITC receivable = posted ITCs');

-- ── 3. filing: roles, order, stale figures, then the return itself ───────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select pg_temp.file(tests.u('dave'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f-dave', (select q2 + 1 from qs), 'regular')$$, '42501', null, 'a Bookkeeper cannot record a return');
select throws_ok($$select pg_temp.file(tests.u('erin'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f-erin', (select q2 + 1 from qs), 'regular')$$, '42501', null, 'a Viewer cannot record a return');
select throws_ok($$select pg_temp.file(tests.u('bob'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f-bob', (select q2 + 1 from qs), 'regular')$$, 'P0002', null, 'a member of another workspace cannot');
select throws_ok($$select pg_temp.file(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q2 from qs)), 'f-order', (select q3 from qs), 'regular')$$, '22023', null, 'an earlier open period must be recorded first');
select throws_ok($$select workflow.file_gst_hst_period(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), md5('f-stale')::uuid, (select q2 + 1 from qs), null,
  '{"tax_collected": 1.00, "itc_claimed": 13.00}'::jsonb, 'regular', null, null, 300.00, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)$$, '40001', null, 'figures that no longer match the ledger are refused (stale worksheet)');
select throws_ok($$select pg_temp.file(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f-early', (select q1 + 30 from qs), 'regular')$$, '22023', null, 'a return cannot be recorded before the period ends');
select throws_ok($$select pg_temp.file(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f-quick', (select q2 + 1 from qs), 'quick', 10.00)$$, '22023', null, 'the method must be the one in force for the period');
select throws_ok($$select workflow.file_gst_hst_period(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), md5('f-bad')::uuid, (select q2 + 1 from qs), null,
  '{"tax_collected": 39.00, "itc_claimed": 13.00}'::jsonb, 'regular', null, null, 300.00, '{}'::jsonb, '[]'::jsonb,
  '[{"system_key":"gst_collected","debit":39.00},{"system_key":"itc_receivable","credit":13.00},{"system_key":"gst_net_payable","credit":20.00},{"system_key":"bank_placeholder","credit":6.00}]'::jsonb)$$, '22023', null, 'lines that name an unknown account are refused');
select throws_ok($$select workflow.file_gst_hst_period(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), md5('f-bad2')::uuid, (select q2 + 1 from qs), null,
  '{"tax_collected": 39.00, "itc_claimed": 13.00}'::jsonb, 'regular', null, null, 300.00, '{}'::jsonb, '[]'::jsonb,
  '[{"system_key":"gst_collected","debit":39.00},{"system_key":"itc_receivable","credit":13.00},{"system_key":"gst_net_payable","credit":20.00},{"system_key":"other_income","credit":6.00}]'::jsonb)$$, 'NL013', null, 'a return entry that does not match the worksheet is refused by the verifier');
create temp table f1 as select pg_temp.file(tests.u('frank'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f1', (select q2 + 1 from qs), 'regular') as id;
select tests.logout();
select is((select status from public.gst_hst_periods where id = (select id from f1)), 'filed', 'the Accountant recorded the return: the period is filed');
select is((select net_tax from public.gst_hst_periods where id = (select id from f1)), 26.00, 'net tax = 39.00 collected - 13.00 credits = 26.00');
select is((select tax_collected from public.gst_hst_periods where id = (select id from f1)), 39.00, 'the snapshot holds tax collected');
select is(pg_temp.bal(tests.corp('P5'), 'gst_net_payable'), -26.00, 'R13: GST/HST payable to the CRA is credited with net tax');
select is(pg_temp.bal(tests.corp('P5'), 'itc_receivable'), 0.00, 'R13: the ITC receivable of the period is cleared');
select is(pg_temp.bal(tests.corp('P5'), 'gst_collected'), -39.00, 'R13: collected is cleared for quarter 1 only (quarter 2 stays open)');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('P5') and status = 'locked' and lock_source = 'gst_hst_filed'), 3, 'filing locked the three months of the quarter');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('P5') and status = 'open' and period_start >= (select q2 from qs)), (select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('P5') and period_start >= (select q2 from qs)), 'later months stay open');
select is((select count(*)::int from ledger.period_lock_events where corporation_id = tests.corp('P5') and source = 'gst_hst_filed'), 3, 'each lock wrote a lock event with source gst_hst_filed');
select throws_ok($$select pg_temp.new_invoice(tests.corp('P5'), md5('p5c1')::uuid, (select q1 + 12 from qs), 10.00, md5('late1')::uuid)$$, 'NL010', null, 'nothing can be posted into a month locked by the filing');
select throws_ok($$update public.gst_hst_periods set net_tax = 1.00 where id = (select id from f1)$$, '42501', null, 'a filed period cannot be changed (not even by its owner role)');
select tests.login_as_service();
select is(pg_temp.file(tests.u('frank'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f1', (select q2 + 1 from qs), 'regular'), (select id from f1), 'the same request id replays the same filing (idempotent)');
select throws_ok($$select pg_temp.file(tests.u('frank'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q1 from qs)), 'f1-again', (select q2 + 1 from qs), 'regular')$$, '23505', null, 'a different request cannot file the same period twice');
select tests.logout();
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('P5') and source_type = 'gst_hst_period'), 1, 'one filing entry exists');
select is((select entry_date from ledger.journal_entries where corporation_id = tests.corp('P5') and source_type = 'gst_hst_period'), (select period_end from public.gst_hst_periods where id = (select id from f1)), 'the return entry is dated at the period end');
select is(((select sum(case when l.gst_hst_period_id is null then 0 else l.credit - l.debit end) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
  where l.corporation_id = tests.corp('P5') and a.system_key = 'gst_collected' and l.gst_hst_period_id = (select id from f1))), 39.00, 'INVARIANT: lines attributed to a filed period equal its stored snapshot');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('P5')), 0.00, 'the trial balance sums to zero');

-- ── 4. an unlocked month, a late correction, and the filed return that does not move ─────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.unlock_period(tests.u('dave'), tests.corp('P5'), pg_temp.fp(tests.corp('P5'), (select q1 + 12 from qs)), 'a reason')$$, '42501', null, 'a Bookkeeper cannot unlock');
select throws_ok($$select workflow.unlock_period(tests.u('alice'), tests.corp('P5'), pg_temp.fp(tests.corp('P5'), (select q1 + 12 from qs)), 'no')$$, '22023', null, 'unlocking needs a reason of five characters');
select lives_ok($$select workflow.unlock_period(tests.u('alice'), tests.corp('P5'), pg_temp.fp(tests.corp('P5'), (select q1 + 12 from qs)), 'Correct a missed invoice')$$, 'the Owner unlocks a month with a reason');
create temp table i4 as select pg_temp.new_invoice(tests.corp('P5'), md5('p5c1')::uuid, (select q1 + 12 from qs), 50.00, md5('i4')::uuid) as id;   -- tax 6.50, dated in the FILED quarter
select tests.logout();
select is((select count(*)::int from ledger.journal_lines l where l.corporation_id = tests.corp('P5') and l.gst_hst_period_id = pg_temp.period_of(tests.corp('P5'), (select q2 from qs)) and l.entry_date < (select q2 from qs)), 2,
  'a correction dated in a filed period is reported in the next open period (revenue and tax lines)');
select is(((pg_temp.figs(tests.corp('P5'), (select id from f1))) ->> 'tax_collected')::numeric, 39.00, 'the filed return still shows what was filed');
select is(((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q2 from qs)))) ->> 'tax_collected')::numeric, 45.50, 'the next open period carries the correction (39.00 + 6.50)');
select is(((pg_temp.figs(tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q2 from qs)))) ->> 'late_correction_lines')::int, 2, 'the worksheet counts the late-correction lines so the screen can flag them');
select is((select status from public.gst_hst_periods where id = (select id from f1)), 'filed', 'unlocking a month never un-files the return');
select tests.login_as_service();
select lives_ok($$select workflow.relock_period(tests.u('alice'), tests.corp('P5'), pg_temp.fp(tests.corp('P5'), (select q1 + 12 from qs)), 'Done')$$, 'the month is locked again');
select tests.logout();

-- ── 5. quarter 2 is a refund-free, owing return; then payments ────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table f2 as select pg_temp.file(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q2 from qs)), 'f2', (select q3 + 1 from qs), 'regular') as id;
select tests.logout();
select is((select net_tax from public.gst_hst_periods where id = (select id from f2)), 45.50, 'quarter 2: 39.00 + the 6.50 correction = 45.50 owing');
select is(pg_temp.bal(tests.corp('P5'), 'gst_net_payable'), -71.50, 'the payable account holds both returns (26.00 + 45.50)');
select tests.login_as_service();
select throws_ok($$select workflow.record_gst_hst_payment(tests.u('dave'), tests.corp('P5'), (select id from f1), 'remittance', (select q3 + 1 from qs), md5('p5b1')::uuid, 10.00, 'x', md5('pay-dave')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 10.00), jsonb_build_object('system_key', 'bank:' || md5('p5b1')::uuid, 'credit', 10.00)))$$, '42501', null, 'a Bookkeeper cannot record a GST/HST payment');
select throws_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('P5'), (select id from f1), 'refund_received', (select q3 + 1 from qs), md5('p5b1')::uuid, 5.00, 'x', md5('pay-refund')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'bank:' || md5('p5b1')::uuid, 'debit', 5.00), jsonb_build_object('system_key', 'gst_net_payable', 'credit', 5.00)))$$, '22023', null, 'a return that owes money has no refund to receive');
select throws_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('P5'), pg_temp.period_of(tests.corp('P5'), (select q3 from qs)), 'remittance', current_date, md5('p5b1')::uuid, 5.00, 'x', md5('pay-open')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 5.00), jsonb_build_object('system_key', 'bank:' || md5('p5b1')::uuid, 'credit', 5.00)))$$, '22023', null, 'a payment needs a filed return');
select throws_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('P5'), (select id from f1), 'remittance', (select q3 + 1 from qs), md5('p5b1')::uuid, 10.00, 'x', md5('pay-wrong')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 10.00), jsonb_build_object('system_key', 'other_income', 'credit', 10.00)))$$, 'NL013', null, 'a payment entry that touches another account is refused');
create temp table pm1 as select workflow.record_gst_hst_payment(tests.u('frank'), tests.corp('P5'), (select id from f1), 'remittance', (select q3 + 1 from qs), md5('p5b1')::uuid, 10.00, 'part', md5('pay1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 10.00), jsonb_build_object('system_key', 'bank:' || md5('p5b1')::uuid, 'credit', 10.00))) as id;
select is(workflow.record_gst_hst_payment(tests.u('frank'), tests.corp('P5'), (select id from f1), 'remittance', (select q3 + 1 from qs), md5('p5b1')::uuid, 10.00, 'part', md5('pay1')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 10.00), jsonb_build_object('system_key', 'bank:' || md5('p5b1')::uuid, 'credit', 10.00))), (select id from pm1), 'a repeated payment request is the same payment');
select lives_ok($$select workflow.record_gst_hst_payment(tests.u('frank'), tests.corp('P5'), (select id from f1), 'remittance', (select q3 + 2 from qs), md5('p5b1')::uuid, 16.00, 'rest', md5('pay2')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 16.00), jsonb_build_object('system_key', 'bank:' || md5('p5b1')::uuid, 'credit', 16.00)))$$, 'the rest of the return is paid');
select tests.logout();
select is((select payment_status from public.gst_hst_period_overview where id = (select id from f1)), 'paid', 'quarter 1 is paid in full');
select is((select payment_status from public.gst_hst_period_overview where id = (select id from f2)), 'owing', 'quarter 2 is still owing');
select is(pg_temp.bal(tests.corp('P5'), 'gst_net_payable'), -45.50, 'RECONCILIATION: the payable balance = what is still owing across returns');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('P5')), 0.00, 'the trial balance still sums to zero');

-- ── 6. a nil return and a refund return ───────────────────────────────────────────────────────────────────────────────────
-- (quarter 3 has no activity yet: it is not complete, so use a new corporation with a completed empty period)
insert into public.corporations (id, workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day) select tests.corp('N1'), tests.ws('A'), 'Nil Corp', fye_month, fye_day from cfg;
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('N1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('n1b')::uuid, tests.corp('N1'), 'Chequing', 'chequing');
create temp table nq as select start_date as q1 from ledger.fiscal_years where corporation_id = tests.corp('N1') and current_date between start_date and end_date;
grant select on nq to public;
select tests.login_as_service();
select is(workflow.generate_gst_hst_periods(tests.u('alice'), tests.corp('N1'), current_date) > 0, true, 'periods are generated from the registration history');
select tests.logout();
select is((select count(*)::int from public.gst_hst_periods where corporation_id = tests.corp('N1') and period_start <= current_date and period_end >= current_date), 1, 'the generated periods include the current one');
select tests.login_as_service();
select is(workflow.generate_gst_hst_periods(tests.u('alice'), tests.corp('N1'), current_date), 0, 'generating again creates nothing');
select throws_ok($$select workflow.generate_gst_hst_periods(tests.u('erin'), tests.corp('N1'), current_date)$$, '42501', null, 'a Viewer cannot generate periods');
create temp table nf as select pg_temp.file(tests.u('alice'), tests.corp('N1'), pg_temp.period_of(tests.corp('N1'), (select q1 + 5 from nq)), 'nil', (select q1 + 100 from nq), 'regular') as id;
select tests.logout();
select is((select net_tax from public.gst_hst_periods where id = (select id from nf)), 0.00, 'a nil return is recorded with net tax 0.00');
select is((select filing_entry_id from public.gst_hst_periods where id = (select id from nf)), null, 'a nil return posts no entry');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('N1') and status = 'locked' and lock_source = 'gst_hst_filed'), 3, 'a nil return still locks the quarter');
select tests.login_as_service();
create temp table nr as select pg_temp.new_expense(tests.corp('N1'), md5('n1b')::uuid, (select q1 + 100 from nq), 'refund-expense') as id;
select tests.logout();
select is((select count(*)::int from public.gst_hst_periods where corporation_id = tests.corp('N1') and status = 'filed'), 1, 'only the nil quarter is filed');
-- the second quarter has only an input tax credit: a refund return (the sides flip)
select tests.login_as_service();
create temp table nf2 as select pg_temp.file(tests.u('alice'), tests.corp('N1'), pg_temp.period_of(tests.corp('N1'), (select q1 + 100 from nq)), 'nf2', ((select q1 from nq) + interval '6 months')::date + 1, 'regular') as id;
select tests.logout();
select is((select net_tax from public.gst_hst_periods where id = (select id from nf2)), -13.00, 'a return with more credits than tax collected has a negative net tax (a refund)');
select is(pg_temp.bal(tests.corp('N1'), 'gst_net_payable'), 13.00, 'the refund is a debit balance on the payable account');
select tests.login_as_service();
select throws_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('N1'), (select id from nf2), 'remittance', current_date, md5('n1b')::uuid, 5.00, 'x', md5('n-remit')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 5.00), jsonb_build_object('system_key', 'bank:' || md5('n1b')::uuid, 'credit', 5.00)))$$, '22023', null, 'a refund return has nothing to remit');
select lives_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('N1'), (select id from nf2), 'refund_received', current_date, md5('n1b')::uuid, 13.00, 'x', md5('n-ok')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'bank:' || md5('n1b')::uuid, 'debit', 13.00), jsonb_build_object('system_key', 'gst_net_payable', 'credit', 13.00)))$$, 'the refund is recorded when it arrives');
select tests.logout();
select is((select payment_status from public.gst_hst_period_overview where id = (select id from nf2)), 'refunded', 'the refund return is shown as refunded');
select is(pg_temp.bal(tests.corp('N1'), 'gst_net_payable'), 0.00, 'RECONCILIATION: nothing is owed or due after the refund');

-- ── 7. the Quick Method records what the person entered ──────────────────────────────────────────────────────────────────
insert into public.corporation_gst_methods (workspace_id, corporation_id, method, effective_from) values (tests.ws('A'), tests.corp('Q1'), 'quick', date '2020-01-01');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('q1b')::uuid, tests.corp('Q1'), 'Chequing', 'chequing');
insert into public.clients (id, corporation_id, name, province_for_tax) values (md5('q1c')::uuid, tests.corp('Q1'), 'Client', 'ON');
create temp table qq as select
  (select start_date from ledger.fiscal_years where corporation_id = tests.corp('Q1') and current_date between start_date and end_date) as fy;
grant select on qq to public;
select tests.login_as_service();
create temp table qi as select pg_temp.new_invoice(tests.corp('Q1'), md5('q1c')::uuid, (select fy + 10 from qq), 1000.00, md5('qi')::uuid) as id;   -- tax 130.00
select tests.logout();
select is(((pg_temp.figs(tests.corp('Q1'), pg_temp.period_of(tests.corp('Q1'), (select fy + 10 from qq)))) ->> 'tax_collected')::numeric, 130.00, 'Quick Method corporation: tax collected is still the normal tax');
select tests.login_as_service();
select throws_ok($$select pg_temp.file(tests.u('alice'), tests.corp('Q1'), pg_temp.period_of(tests.corp('Q1'), (select fy + 10 from qq)), 'q-none', (select fy + 100 from qq), 'quick', null)$$, '22023', null, 'a Quick Method return needs the remittance from the return');
select throws_ok($$select pg_temp.file(tests.u('alice'), tests.corp('Q1'), pg_temp.period_of(tests.corp('Q1'), (select fy + 10 from qq)), 'q-over', (select fy + 100 from qq), 'quick', 130.01)$$, '22023', null, 'the remittance cannot exceed the tax collected');
select throws_ok($$select pg_temp.file(tests.u('alice'), tests.corp('Q1'), pg_temp.period_of(tests.corp('Q1'), (select fy + 10 from qq)), 'q-reg', (select fy + 100 from qq), 'regular', null)$$, '22023', null, 'the regular method is refused for a Quick Method period');
create temp table qf as select pg_temp.file(tests.u('alice'), tests.corp('Q1'), pg_temp.period_of(tests.corp('Q1'), (select fy + 10 from qq)), 'qf', (select fy + 100 from qq), 'quick', 88.00) as id;
select tests.logout();
select is(pg_temp.bal(tests.corp('Q1'), 'quick_method_income'), -42.00, 'R13 Quick Method: the retained difference (130.00 - 88.00) is income');
select is(pg_temp.bal(tests.corp('Q1'), 'gst_net_payable'), -88.00, 'R13 Quick Method: the remittance entered is what is owed');
select is((select net_tax from public.gst_hst_periods where id = (select id from qf)), 88.00, 'the period records the entered remittance as net tax');
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('Q1')), 0.00, 'the Quick Method books balance');


-- a payment of a balance from before NorthLedger is not mislabelled as an instalment, and is not tied to a return
select tests.login_as_service();
select throws_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('Q1'), (select id from qf), 'prior_balance', (select fy + 101 from qq), md5('q1b')::uuid, 10.00, 'x', md5('pb-bad')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 10.00), jsonb_build_object('system_key', 'bank:' || md5('q1b')::uuid, 'credit', 10.00)))$$, '22023', null, 'a prior-balance payment is not tied to a return');
select lives_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('Q1'), null, 'prior_balance', (select fy + 101 from qq), md5('q1b')::uuid, 10.00, 'opening balance', md5('pb')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 10.00), jsonb_build_object('system_key', 'bank:' || md5('q1b')::uuid, 'credit', 10.00)))$$, 'a balance from before NorthLedger can be paid');
select lives_ok($$select workflow.record_gst_hst_payment(tests.u('alice'), tests.corp('Q1'), (select id from qf), 'remittance', (select fy + 101 from qq), md5('q1b')::uuid, 90.00, 'actual return', md5('pb-over')::uuid,
  jsonb_build_array(jsonb_build_object('system_key', 'gst_net_payable', 'debit', 90.00), jsonb_build_object('system_key', 'bank:' || md5('q1b')::uuid, 'credit', 90.00)))$$, 'a payment above the recorded net tax is allowed (the API warns); the filed return can differ');
select tests.logout();
select is(pg_temp.bal(tests.corp('Q1'), 'gst_net_payable'), 12.00, 'the excess stays on the payable account as a debit for the accountant (88.00 owed, 100.00 paid)');

-- ── 7b. Quick Method columns by province and date (Nova Scotia changed on 2025-04-01) ─────────────────────────────────────
select is((select rate_column::int from ref.quick_method_columns where jurisdiction = 'NS' and date '2025-03-31' between effective_from and coalesce(effective_to, date '9999-12-31')), 4, 'Nova Scotia is in the HST 15% column until 2025-03-31');
select is((select rate_column::int from ref.quick_method_columns where jurisdiction = 'NS' and date '2025-04-01' between effective_from and coalesce(effective_to, date '9999-12-31')), 3, 'Nova Scotia is in the HST 14% column from 2025-04-01');
select is((select rate_column::int from ref.quick_method_columns where jurisdiction = 'ON' and date '2026-05-01' between effective_from and coalesce(effective_to, date '9999-12-31')), 2, 'Ontario is in the HST 13% column');
select is((select rate_column::int from ref.quick_method_columns where jurisdiction = 'AB' and date '2026-05-01' between effective_from and coalesce(effective_to, date '9999-12-31')), 1, 'Alberta is in the GST 5% column');
select is((select count(*)::int from ref.quick_method_columns where jurisdiction = 'BC' and date '2011-01-01' between effective_from and coalesce(effective_to, date '9999-12-31')), 0, 'British Columbia has no column while it was an HST province (the page lists none)');
select is((select remittance_percent from ref.quick_method_rates where rate_column = 4 and applicable_rate = 15), 10.0000, 'column 4 at 15% = 10.0');
select is((select count(*)::int from ref.quick_method_rates), 16, 'the services table has 4 columns x 4 rates');
select is((select count(*)::int from ref.quick_method_rates where verification_status = 'verified'), 0, 'no Quick Method rate is marked verified: they were read through a fetch helper');

-- ── 7a2. the Quick Method estimate is off until a CPA validation date is recorded (D-115) ──────────────────────────────────
select is((select enabled from ref.feature_flags where key = 'quick_method_estimate'), false, 'the Quick Method estimate flag is off by default');
select throws_ok($$update ref.feature_flags set enabled = true where key = 'quick_method_estimate'$$, '23514', null, 'it cannot be switched on without a CPA validation date');

-- ── 7c. a change of registration re-cuts empty open periods and refuses to move one with activity ─────────────────────────
insert into public.corporations (id, workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day) values (tests.corp('RC'), tests.ws('A'), 'Recut', 12, 31);
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('RC'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
select tests.login_as_service();
select workflow.generate_gst_hst_periods(tests.u('alice'), tests.corp('RC'), current_date);
select tests.logout();
create temp table rc_before as select count(*)::int n from public.gst_hst_periods where corporation_id = tests.corp('RC') and frequency = 'quarterly';
select ok((select n from rc_before) > 0, 'quarterly periods exist for the corporation');
update public.corporation_gst_registrations set filing_frequency = 'monthly' where corporation_id = tests.corp('RC');
set constraints corporation_gst_registrations_reconcile immediate;
set constraints corporation_gst_registrations_reconcile deferred;
select is((select count(*)::int from public.gst_hst_periods where corporation_id = tests.corp('RC') and frequency = 'quarterly' and status = 'open'), 0, 'changing the frequency removed the empty open quarterly periods');
select is((select frequency from private.gst_period_bounds(tests.corp('RC'), date '2026-05-10')), 'monthly', 'new periods follow the new frequency');
update public.corporation_gst_registrations set filing_frequency = 'quarterly' where corporation_id = tests.corp('RC');
set constraints corporation_gst_registrations_reconcile immediate;
set constraints corporation_gst_registrations_reconcile deferred;
insert into public.clients (id, corporation_id, name, province_for_tax) values (md5('rcc')::uuid, tests.corp('RC'), 'Client', 'ON');
select tests.login_as_service();
select pg_temp.new_invoice(tests.corp('RC'), md5('rcc')::uuid, (date_trunc('month', current_date))::date + 2, 100.00, md5('rci')::uuid);
select tests.logout();
update public.corporation_gst_registrations set filing_frequency = 'monthly' where corporation_id = tests.corp('RC');
select throws_ok($$set constraints corporation_gst_registrations_reconcile immediate$$, '22023', null, 'a period with recorded activity cannot be re-cut by a change of registration');
set constraints corporation_gst_registrations_reconcile deferred;
update public.corporation_gst_registrations set filing_frequency = 'quarterly' where corporation_id = tests.corp('RC');

-- ── 8. tenants and roles on the tables ───────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('erin'));
select is((select count(*) > 0 from public.gst_hst_periods where corporation_id = tests.corp('P5')), true, 'a Viewer can read the GST/HST periods (gst.read)');
select throws_ok($$insert into public.gst_hst_periods (workspace_id, corporation_id, period_start, period_end, frequency, filing_due_date) values (tests.ws('A'), tests.corp('P5'), date '2000-01-01', date '2000-03-31', 'quarterly', date '2000-04-30')$$, '42501', null, 'a user session cannot write a period');
select throws_ok($$delete from public.gst_hst_periods where corporation_id = tests.corp('P5')$$, '42501', null, 'a user session cannot delete a period');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.gst_hst_periods), 0, 'another workspace sees no periods');
select is((select count(*)::int from public.gst_hst_payments), 0, 'another workspace sees no GST/HST payments');
select tests.logout();
select tests.login_as(tests.u('dave'));
select is((select count(*)::int from public.gst_hst_periods where corporation_id = tests.corp('N1')), 0, 'a member scoped to other corporations cannot read this corporation''s periods');
select is((select count(*) > 0 from public.gst_hst_periods where corporation_id = tests.corp('P5')), true, 'the Bookkeeper reads the periods of a corporation they belong to');
select tests.logout();
select * from finish();
rollback;
