-- Phase 2b: closing and reopening fiscal years (ACCOUNTING-MODEL §4 rule 5): one transaction, through the ordinary
-- post_entry (no exception), latest-year-only reopening, idempotent requests, role gating, no posting into a closed year.
begin;
select plan(70);

select tests.build_world();
select tests.install_ledger_example();

create function pg_temp.fy(n integer) returns uuid language sql security definer as $$
  select id from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset n limit 1 $$;
create function pg_temp.fy_start(n integer) returns date language sql security definer as $$
  select start_date from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset n limit 1 $$;
create function pg_temp.fy_end(n integer) returns date language sql security definer as $$
  select end_date from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset n limit 1 $$;
-- net debit balance of a system account between two dates (all entries, including closing and reversal entries)
create function pg_temp.bal(p_key text, p_from date, p_to date) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
  where l.corporation_id = tests.corp('A1') and a.system_key = p_key and l.entry_date between p_from and p_to $$;
create function pg_temp.period_status(p_year integer, p_n integer) returns text language sql security definer as $$
  select status || ':' || coalesce(lock_source, '') from ledger.fiscal_periods where corporation_id = tests.corp('A1') and fiscal_year_id = pg_temp.fy(p_year)
  order by period_start offset p_n limit 1 $$;
create function pg_temp.nth_period(p_year integer, p_n integer) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = tests.corp('A1') and fiscal_year_id = pg_temp.fy(p_year) order by period_start offset p_n limit 1 $$;
create function pg_temp.last_period(p_year integer) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = tests.corp('A1') and fiscal_year_id = pg_temp.fy(p_year) order by period_start desc limit 1 $$;
grant execute on function pg_temp.nth_period(integer, integer), pg_temp.last_period(integer) to public;
grant execute on function pg_temp.fy(integer), pg_temp.fy_start(integer), pg_temp.fy_end(integer), pg_temp.bal(text, date, date), pg_temp.period_status(integer, integer) to public;
create function pg_temp.probe_owner(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlstate; end $$;
create function pg_temp.as_wf(p_sql text) returns void language plpgsql as $$
begin set local role nl_workflow; execute p_sql; reset role; exception when others then reset role; raise; end $$;

-- activity in the first fiscal year: revenue 1000 (a document), salaries 300 and a dividend 50 (registered free source)
insert into public.zz_docs (id, corporation_id, doc_date, amount) values
  (md5('rev1')::uuid, tests.corp('A1'), pg_temp.fy_start(0) + 20, 1000.00),
  (md5('rev2')::uuid, tests.corp('A1'), pg_temp.fy_start(1) + 10, 77.00);
select tests.login_as_service();
select lives_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('rev1')::uuid), 'revenue posts in year 1');
select lives_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('rev2')::uuid), 'revenue posts in year 2');
select lives_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"salaries","debit":300},{"system_key":"accrued_liabilities","credit":300}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.fy_start(0) + 25), 'salaries post in year 1');
select lives_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"dividends_declared","debit":50},{"system_key":"dividends_payable","credit":50}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.fy_start(0) + 26), 'a dividend posts in year 1');
-- lock a middle month manually and the last month too, so the close has to unlock the last one
select lives_ok(format($f$select workflow.lock_period(%L, %L, %L, 'mid-year review')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.nth_period(0, 5)), 'a middle month is locked manually');
select lives_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.last_period(0)), 'the last month is locked');

-- ── gating and ordering ───────────────────────────────────────────────────────────────────────────────────────────────
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('dave'), tests.corp('A1'), pg_temp.fy(0)), '42501', null, 'a Bookkeeper cannot close a year');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('carol'), tests.corp('A1'), pg_temp.fy(0)), '42501', null, 'an Admin cannot close a year');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('bob'), tests.corp('A1'), pg_temp.fy(0)), 'P0002', null, 'another workspace gets "not found"');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(1)), '22023', null, 'years close in order: close the earlier year first');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('alice'), tests.corp('A2'), pg_temp.fy(0)), 'P0002', null, 'a year of A1 cannot be closed through A2');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, null)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(0)), '22023', null, 'a request id is required');

-- ── close year 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────
create temp table close1 as select workflow.close_fiscal_year(tests.u('frank'), tests.corp('A1'), pg_temp.fy(0), md5('c1')::uuid, 'FY review') as id;
select tests.logout();
select is((select status from ledger.fiscal_years where id = pg_temp.fy(0)), 'closed', 'year 1 is closed (an Accountant may close)');
select is((select kind || ':' || entry_date::text from ledger.journal_entries where id = (select closing_entry_id from ledger.fiscal_years where id = pg_temp.fy(0))),
  'closing:' || pg_temp.fy_end(0)::text, 'the closing entry is dated at the year end');
select is((select source_type || ':' || source_event || ':' || (source_id = (select id from close1))::text from ledger.journal_entries where id = (select closing_entry_id from ledger.fiscal_years where id = pg_temp.fy(0))),
  'fiscal_year_closing:close:true', 'and is sourced from the closing record');
select is(pg_temp.bal('revenue_services', pg_temp.fy_start(0), pg_temp.fy_end(0)), 0.00, 'revenue of year 1 is closed to zero');
select is(pg_temp.bal('salaries', pg_temp.fy_start(0), pg_temp.fy_end(0)), 0.00, 'expenses of year 1 are closed to zero');
select is(pg_temp.bal('dividends_declared', pg_temp.fy_start(0), pg_temp.fy_end(0)), 0.00, 'dividends declared are closed to retained earnings');
select is(pg_temp.bal('retained_earnings', pg_temp.fy_start(0), pg_temp.fy_end(0)), -650.00, 'retained earnings received the net: 1000 - 300 - 50 = 650 (credit)');
select is(pg_temp.bal('revenue_services', pg_temp.fy_start(1), pg_temp.fy_end(1)), -77.00, 'year 2 is untouched by the close of year 1');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('A1') and fiscal_year_id = pg_temp.fy(0) and status = 'locked'),
  (select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('A1') and fiscal_year_id = pg_temp.fy(0)), 'every month of year 1 is locked');
select is(pg_temp.period_status(0, 5), 'locked:manual', 'the month locked by hand keeps its source');
select is(pg_temp.period_status(0, 0), 'locked:year_close', 'a month that was open was locked by the close');
select is((select string_agg(action || ':' || source, ',' order by occurred_at) from ledger.period_lock_events e
           where e.fiscal_period_id = (select id from ledger.fiscal_periods where corporation_id = tests.corp('A1') and fiscal_year_id = pg_temp.fy(0) order by period_start desc limit 1)),
  'lock:manual,unlock:year_close,relock:year_close', 'the last month was unlocked, posted into and relocked, each step with a lock event');
select is((select sum(debit) - sum(credit) from ledger.journal_lines where corporation_id = tests.corp('A1')), 0.00, 'the trial balance still sums to zero');

select tests.login_as_service();
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":5},{"system_key":"opening_balance_equity","debit":5}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.fy_start(0) + 3), 'NL011', null, 'nothing posts into a closed year');
select throws_ok(format($f$select workflow.unlock_period(%L, %L, %L, 'want to edit')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.nth_period(0, 0)), 'NL011', null, 'a month of a closed year cannot be unlocked: reopen the year first');
select is((select workflow.close_fiscal_year(tests.u('frank'), tests.corp('A1'), pg_temp.fy(0), md5('c1')::uuid)), (select id from close1), 'the same request id replays the close');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, %L)$f$, tests.u('frank'), tests.corp('A1'), pg_temp.fy(1), md5('c1')::uuid), '23505', null, 'a request id cannot be reused for another year');
select throws_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('frank'), tests.corp('A1'), pg_temp.fy(0)), '23505', null, 'a closed year cannot be closed again');
select tests.logout();
select is((select count(*)::int from ledger.fiscal_year_closings where fiscal_year_id = pg_temp.fy(0)), 1, 'the replay wrote no second closing record');
select throws_ok(format($f$insert into public.zz_docs (corporation_id, doc_date, amount) values (%L, %L, 5)$f$, tests.corp('A1'), pg_temp.fy_start(0) + 3), 'NL011', null, 'the period guard on source tables also refuses a closed year');
select is(pg_temp.probe_owner('update ledger.fiscal_year_closings set reason = ''x'''), '42501', 'closing records are append-only (owner update)');
select is(pg_temp.probe_owner('delete from ledger.fiscal_year_closings'), '42501', 'closing records are append-only (owner delete)');

-- ── close year 2, then the reopen rules ────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
select lives_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(1), md5('c2')::uuid), 'year 2 closes once year 1 is closed');
select throws_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, gen_random_uuid(), 'need to adjust')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(0)), '22023', null, 'by default only the latest closed year can be reopened (closed stays closed unless explicitly allowed)');
select throws_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, gen_random_uuid(), 'need to adjust')$f$, tests.u('dave'), tests.corp('A1'), pg_temp.fy(1)), '42501', null, 'a Bookkeeper cannot reopen');
select throws_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, gen_random_uuid(), 'x')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(1)), '22023', null, 'reopening needs a reason');
create temp table reopen2 as select workflow.reopen_fiscal_year(tests.u('alice'), tests.corp('A1'), pg_temp.fy(1), md5('r2')::uuid, 'auditor found an error') as id;
select tests.logout();
select is((select status from ledger.fiscal_years where id = pg_temp.fy(1)), 'open', 'year 2 is open again');
select is((select closing_entry_id from ledger.fiscal_years where id = pg_temp.fy(1)), null, 'with no closing entry attached');
select is(pg_temp.bal('revenue_services', pg_temp.fy_start(1), pg_temp.fy_end(1)), -77.00, 'the reversal restored the year''s revenue balance');
select is(pg_temp.bal('retained_earnings', pg_temp.fy_start(1), pg_temp.fy_end(1)), 0.00, 'and removed the year''s retained-earnings movement');
select is((select count(*)::int from ledger.journal_entries r join ledger.journal_entries c on c.corporation_id = r.corporation_id and c.id = r.reverses_entry_id
           where r.corporation_id = tests.corp('A1') and r.kind = 'reversal' and r.entry_date = pg_temp.fy_end(1) and c.kind = 'closing'), 1, 'the closing entry of year 2 was reversed by one entry dated at the year end');
select is(pg_temp.period_status(1, 11), 'locked:year_close', 'months stay locked after reopening: each is unlocked on its own, with a reason');
select is((select count(*)::int from public.notifications where kind = 'period.unlocked' and user_id = tests.u('alice')), 1, 'the Owner was told about the reopen');
select tests.login_as_service();
select is((select workflow.reopen_fiscal_year(tests.u('alice'), tests.corp('A1'), pg_temp.fy(1), md5('r2')::uuid, 'auditor found an error')), (select id from reopen2), 'the same reopen request replays');
select throws_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, gen_random_uuid(), 'not closed any more')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(1)), '23505', null, 'an open year cannot be reopened');
-- re-close: a new closing record, a new key
select lives_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(1), md5('c3')::uuid), 're-closing a reopened year posts a new closing entry (new source row, new key)');
select tests.logout();
select is((select count(*)::int from ledger.fiscal_year_closings where fiscal_year_id = pg_temp.fy(1)), 3, 'year 2 has three closing records: close, reopen, close');
select is(pg_temp.bal('revenue_services', pg_temp.fy_start(1), pg_temp.fy_end(1)), 0.00, 'revenue of year 2 is closed to zero again');
-- an empty year closes without an entry; the calendar can be extended
select tests.login_as_service();
select lives_ok(format($f$select workflow.generate_fiscal_year(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy_end(1) + 1), 'the fiscal calendar is extended by one year');
select lives_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.fy(2)), 'a year with no activity closes');
select tests.logout();
select is((select closing_entry_id from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset 2 limit 1), null, 'without a closing entry (there was nothing to close)');
select tests.login_as_service();
select lives_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, gen_random_uuid(), 'reopening an empty year')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.fy(2)), 'reopening a year that has no closing entry posts no reversal');
-- the explicit option: reopen an EARLIER closed year (year 2 is closed), then unlock one of its months, relock, re-close
select lives_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, gen_random_uuid(), 'prior-year correction', true)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(0)),
  'with the explicit flag an earlier closed year can be reopened');
select tests.logout();
select is((select status from ledger.fiscal_years where id = pg_temp.fy(0)), 'open', 'the earlier year is open');
select is((select status from ledger.fiscal_years where id = pg_temp.fy(1)), 'closed', 'while the later year stays closed with its closing entry intact');
select is(pg_temp.bal('revenue_services', pg_temp.fy_start(0), pg_temp.fy_end(0)), -1000.00, 'the earlier year''s revenue balance is restored by the reversal');
select is((select count(*)::int from public.notifications where kind = 'fiscal_year.reopened_earlier' and user_id = tests.u('alice')), 1, 'the Owner was notified that an earlier year was reopened');
select tests.login_as_service();
select lives_ok(format($f$select workflow.unlock_period(%L, %L, %L, 'correct a prior-year month')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.nth_period(0, 0)), 'a month of the reopened earlier year can now be unlocked');
select lives_ok(format($f$select workflow.relock_period(%L, %L, %L, 'done')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.nth_period(0, 0)), 'and relocked');
select lives_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, gen_random_uuid())$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(0)), 'the earlier year is closed again');
select tests.logout();
select is(pg_temp.bal('revenue_services', pg_temp.fy_start(0), pg_temp.fy_end(0)), 0.00, 'and its revenue is closed to zero again');
select is((select status from ledger.fiscal_years where id = pg_temp.fy(0)), 'closed', 'and it is closed');
select tests.login_as_service();
select throws_ok(format($f$select workflow.generate_fiscal_year(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy_end(1) + 400), '22023', null, 'a fiscal year that leaves a gap is refused');
select throws_ok(format($f$select workflow.generate_fiscal_year(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy_start(1) + 10), '23P01', null, 'an overlapping fiscal year is refused by the exclusion constraint');
select throws_ok(format($f$select workflow.generate_fiscal_year(%L, %L, %L)$f$, tests.u('dave'), tests.corp('A1'), pg_temp.fy_end(1) + 1), '42501', null, 'a Bookkeeper cannot generate fiscal years');
select tests.logout();

-- post_entry itself has no exception: a closing-kind entry into a locked month is refused like any other
select throws_ok(format($f$select pg_temp.as_wf($g$select ledger.post_entry(%L, %L, 'closing', 'fiscal_year_closing', %L, 'close', %L,
  '[{"system_key":"retained_earnings","debit":1},{"system_key":"opening_balance_equity","credit":1}]')$g$)$f$,
  tests.corp('A1'), pg_temp.fy_end(0), md5('x')::uuid, tests.corp('A1')::text || ':fiscal_year_closing:' || md5('x')::uuid::text || ':close'),
  'NL011', null, 'post_entry refuses a closing-kind entry into a closed year (no exception for any kind)');
select is((select sum(debit) - sum(credit) from ledger.journal_lines), 0.00, 'after the whole scripted sequence the ledger sums to zero');
select is((select count(*)::int from (select journal_entry_id from ledger.journal_lines group by journal_entry_id having sum(debit) <> sum(credit)) x), 0, 'and every entry balances');

select * from finish();
rollback;
