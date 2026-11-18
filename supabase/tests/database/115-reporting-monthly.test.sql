-- Phase 6: revenue and expenses by month tie to the ledger, respect roles and tenants, and reject bad windows.
begin;
select no_plan();
select tests.build_world();
select tests.install_ledger_example();
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
grant execute on function pg_temp.d(integer) to public;

insert into public.zz_docs (id, corporation_id, doc_date, amount) values
  (md5('m1')::uuid, tests.corp('A1'), pg_temp.d(-2), 1000.00),
  (md5('m2')::uuid, tests.corp('A1'), pg_temp.d(-2), 250.00),
  (md5('m3')::uuid, tests.corp('A1'), pg_temp.d(0), 400.00);
select tests.login_as_service();
select lives_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5(x)::uuid), 'document ' || x || ' posts') from unnest(array['m1','m2','m3']) x;

create temp table m as select workflow.report_monthly_pl(tests.u('alice'), tests.corp('A1'), pg_temp.d(-3), pg_temp.d(1)) as j;
select is(jsonb_array_length((select j from m)), 2, 'only months with activity are returned');
select is((select j -> 0 ->> 'revenue' from m), '1250.00', 'two documents in the same month add up');
select is((select j -> 1 ->> 'revenue' from m), '400.00', 'the later month is separate');
select is((select j -> 0 ->> 'expenses' from m), '0.00', 'no expenses in those months');
select is((select sum((r ->> 'revenue')::numeric) from m, jsonb_array_elements(m.j) r),
  (select sum((r ->> 'pl_net')::numeric) * -1 from jsonb_array_elements(workflow.report_balances(tests.u('alice'), tests.corp('A1'), pg_temp.d(-3), pg_temp.d(1))) r where r ->> 'account_type' = 'revenue'),
  'the monthly revenue adds up to the profit-and-loss revenue for the same window');
select is(workflow.report_monthly_pl(tests.u('alice'), tests.corp('A1'), pg_temp.d(-12), pg_temp.d(-11)), '[]'::jsonb, 'a window with nothing posted returns nothing');

select throws_ok($$select workflow.report_monthly_pl(tests.u('alice'), tests.corp('A1'), current_date, current_date - 1)$$, '22023', null, 'a window that ends before it starts is refused');
select throws_ok($$select workflow.report_monthly_pl(tests.u('alice'), tests.corp('A1'), current_date - 3000, current_date)$$, '22023', null, 'more than five years is refused');
select throws_ok($$select workflow.report_monthly_pl(tests.u('erin'), tests.corp('A1'), current_date - 30, current_date)$$, 'P0002', null, 'a Viewer cannot read it');
select throws_ok($$select workflow.report_monthly_pl(tests.u('bob'), tests.corp('A1'), current_date - 30, current_date)$$, 'P0002', null, 'another workspace cannot');
select lives_ok($$select workflow.report_monthly_pl(tests.u('dave'), tests.corp('A1'), current_date - 30, current_date)$$, 'a Bookkeeper can');

select * from finish();
rollback;
