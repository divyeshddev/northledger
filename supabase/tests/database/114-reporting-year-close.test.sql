-- Phase 6: the profit-and-loss movement must not change when a fiscal year is closed, reopened and closed again.
-- The closing entry and the reversal posted by a reopen both belong to the year-end close and are excluded from pl_net.
begin;
select plan(12);
select tests.build_world();
select tests.install_ledger_example();

create function pg_temp.fy(n integer) returns uuid language sql security definer as $$
  select id from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset n limit 1 $$;
create function pg_temp.fy_start(n integer) returns date language sql security definer as $$
  select start_date from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset n limit 1 $$;
create function pg_temp.fy_end(n integer) returns date language sql security definer as $$
  select end_date from ledger.fiscal_years where corporation_id = tests.corp('A1') order by start_date offset n limit 1 $$;
grant execute on function pg_temp.fy(integer), pg_temp.fy_start(integer), pg_temp.fy_end(integer) to public;
create function pg_temp.pl(p_key text) returns text language sql security definer as $$
  select r ->> 'pl_net' from jsonb_array_elements(workflow.report_balances(tests.u('alice'), tests.corp('A1'), pg_temp.fy_start(0), pg_temp.fy_end(0))) r
  where r ->> 'system_key' = p_key $$;
grant execute on function pg_temp.pl(text) to public;
create function pg_temp.mo() returns text language sql security definer as $$
  select coalesce(string_agg(r ->> 'revenue', ','), 'none') || ':' || count(*)
  from jsonb_array_elements(workflow.report_monthly_pl(tests.u('alice'), tests.corp('A1'), pg_temp.fy_start(0), pg_temp.fy_end(0))) r $$;
grant execute on function pg_temp.mo() to public;

insert into public.zz_docs (id, corporation_id, doc_date, amount) values (md5('rev1')::uuid, tests.corp('A1'), pg_temp.fy_start(0) + 20, 1000.00);
select tests.login_as_service();
select lives_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('rev1')::uuid), 'revenue posts in year 1');
select is(pg_temp.pl('revenue_services'), '-1000.00', 'before the close: the year''s revenue movement is 1000 (credit)');
select is(pg_temp.mo(), '1000.00:1', 'monthly report before the close: one month, 1000');

select lives_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, %L)$f$, tests.u('frank'), tests.corp('A1'), pg_temp.fy(0), md5('c1')::uuid), 'the year closes');
select is(pg_temp.pl('revenue_services'), '-1000.00', 'after the close: the movement is unchanged (the closing entry is excluded)');
select is(pg_temp.mo(), '1000.00:1', 'monthly report after the close: still one month, 1000');

select lives_ok(format($f$select workflow.reopen_fiscal_year(%L, %L, %L, %L, 'adjusting')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.fy(0), md5('r1')::uuid), 'the year reopens');
select is(pg_temp.pl('revenue_services'), '-1000.00', 'after the reopen: still 1000, not 2000 (the reversal is excluded too)');
select is(pg_temp.mo(), '1000.00:1', 'monthly report after the reopen: still one month, 1000');

select lives_ok(format($f$select workflow.close_fiscal_year(%L, %L, %L, %L)$f$, tests.u('frank'), tests.corp('A1'), pg_temp.fy(0), md5('c2')::uuid), 'the year closes again');
select is(pg_temp.pl('revenue_services'), '-1000.00', 'after closing again: unchanged');
select is(pg_temp.mo(), '1000.00:1', 'monthly report after closing again: unchanged');

select * from finish();
rollback;
