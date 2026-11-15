-- Phase 2b: fiscal year and period generation: Feb 29 year ends, a year end that is not a month end, a short first year,
-- gapless tiling, idempotent provisioning. Assertions are relative to "today" so they hold on any day the suite runs.
begin;
select plan(30);

select tests.build_world();
select tests.create_user('zoe');
insert into public.workspaces (id, name, slug) values (tests.ws('C'), 'Workspace C', 'workspace-c');
insert into public.workspace_entitlements (workspace_id) values (tests.ws('C'));
insert into public.corporations (id, workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day, incorporation_date) values
  (tests.corp('leap'),  tests.ws('C'), 'Leap Corp',  2, 29, null),
  (tests.corp('mid'),   tests.ws('C'), 'Mid Corp',   6, 15, null),
  (tests.corp('short'), tests.ws('C'), 'Short Corp', 12, 31, (date_trunc('year', (now() at time zone 'America/Toronto')::date) + interval '45 days')::date),
  (tests.corp('dec'),   tests.ws('C'), 'Dec Corp',   12, 31, null);

-- the pure date functions are owned by nl_workflow; let this (rolled back) transaction call them as the migration role
set role nl_workflow;
grant execute on function ledger.year_end_on_or_after(date, integer, integer), ledger.make_year_end(integer, integer, integer),
  ledger.provision_corporation(uuid, uuid, integer, integer, text, date), ledger.generate_fiscal_year(uuid, uuid, date, date) to postgres;
reset role;

select is(ledger.year_end_on_or_after('2027-03-01', 2, 29), '2028-02-29'::date, 'Feb 29 year end: after Mar 1 2027 the next one is Feb 29 2028 (leap)');
select is(ledger.year_end_on_or_after('2027-02-01', 2, 29), '2027-02-28'::date, 'Feb 29 year end in a non-leap year is Feb 28');
select is(ledger.year_end_on_or_after('2028-02-29', 2, 29), '2028-02-29'::date, 'a date on the year end belongs to that year');
select is(ledger.year_end_on_or_after('2028-03-01', 2, 29), '2029-02-28'::date, 'the year after a leap year ends on Feb 28');
select is(ledger.year_end_on_or_after('2026-06-16', 6, 15), '2027-06-15'::date, 'a mid-month year end rolls to next year after it passes');
select is(ledger.make_year_end(2026, 4, 31), '2026-04-30'::date, 'a day past the end of a month is clamped to the last day (defensive)');

-- invariants that must hold for every corporation, whatever its year end
create function pg_temp.gaps(p_corp uuid) returns bigint language sql security definer as $$
  select count(*) from (select period_end, lead(period_start) over (order by period_start) as next_start
                        from ledger.fiscal_periods where corporation_id = p_corp) x
  where next_start is not null and next_start <> period_end + 1 $$;
create function pg_temp.year_gaps(p_corp uuid) returns bigint language sql security definer as $$
  select count(*) from (select end_date, lead(start_date) over (order by start_date) as next_start
                        from ledger.fiscal_years where corporation_id = p_corp) x
  where next_start is not null and next_start <> end_date + 1 $$;
create function pg_temp.misfit(p_corp uuid) returns bigint language sql security definer as $$
  select count(*) from (
    select y.id from ledger.fiscal_years y
    where y.corporation_id = p_corp and (
      (select min(period_start) from ledger.fiscal_periods p where p.corporation_id = y.corporation_id and p.fiscal_year_id = y.id) <> y.start_date
      or (select max(period_end) from ledger.fiscal_periods p where p.corporation_id = y.corporation_id and p.fiscal_year_id = y.id) <> y.end_date)) x $$;
grant execute on function pg_temp.gaps(uuid), pg_temp.year_gaps(uuid), pg_temp.misfit(uuid) to public;

select is(pg_temp.gaps(tests.corp('dec')) + pg_temp.gaps(tests.corp('leap')) + pg_temp.gaps(tests.corp('mid')) + pg_temp.gaps(tests.corp('short')), 0::bigint, 'periods tile the calendar without a gap or overlap for every corporation');
select is(pg_temp.year_gaps(tests.corp('dec')) + pg_temp.year_gaps(tests.corp('leap')) + pg_temp.year_gaps(tests.corp('mid')) + pg_temp.year_gaps(tests.corp('short')), 0::bigint, 'fiscal years are contiguous');
select is(pg_temp.misfit(tests.corp('dec')) + pg_temp.misfit(tests.corp('leap')) + pg_temp.misfit(tests.corp('mid')) + pg_temp.misfit(tests.corp('short')), 0::bigint, 'each year starts and ends exactly where its first and last period do');
select ok((select bool_and((now() at time zone 'America/Toronto')::date between (select min(start_date) from ledger.fiscal_years y where y.corporation_id = c.id)
                                          and (select max(end_date) from ledger.fiscal_years y where y.corporation_id = c.id))
           from public.corporations c where c.workspace_id = tests.ws('C')), 'every corporation''s calendar covers today');
select is((select count(*)::int from ledger.fiscal_years where corporation_id = tests.corp('dec')), 2, 'two fiscal years are provisioned');

-- December year end: twelve whole months per year
select is((select count(*)::int from ledger.fiscal_periods p join ledger.fiscal_years y on y.corporation_id = p.corporation_id and y.id = p.fiscal_year_id
           where p.corporation_id = tests.corp('dec') and y.start_date = (select min(start_date) from ledger.fiscal_years where corporation_id = tests.corp('dec'))), 12, 'a calendar year has 12 periods');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('dec') and period_start <> date_trunc('month', period_start)::date), 0, 'and every period starts on the first of a month');

-- Feb 29 year end: each year ends on the last day of February of its calendar year
select is((select count(*)::int from ledger.fiscal_years where corporation_id = tests.corp('leap')
           and end_date <> (date_trunc('month', make_date(extract(year from end_date)::int, 2, 1)) + interval '1 month - 1 day')::date), 0,
  'every year of the Feb 29 corporation ends on the last day of February (28 or 29)');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('leap')
           and period_end <> (date_trunc('month', period_start) + interval '1 month - 1 day')::date), 0, 'Feb 29 corporation: every period is a whole calendar month');
select ok((select max(end_date) - min(start_date) <= 365 * 2 + 1 from ledger.fiscal_years where corporation_id = tests.corp('leap')), 'and the two years fit in two years plus a leap day');

-- mid-month year end (June 15): the last period of a year is partial and the next year starts the day after
select is((select count(*)::int from ledger.fiscal_years where corporation_id = tests.corp('mid') and (extract(month from end_date), extract(day from end_date)) <> (6, 15)), 0, 'every year ends on June 15');
select is((select count(*)::int from ledger.fiscal_periods p join ledger.fiscal_years y on y.corporation_id = p.corporation_id and y.id = p.fiscal_year_id
           where p.corporation_id = tests.corp('mid') and p.period_end = y.end_date and p.period_start = date_trunc('month', y.end_date)::date), 2,
  'the last period of each year runs from June 1 to June 15 (partial month)');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('mid') and extract(month from period_start) = 6 and extract(day from period_start) = 16
           and period_end = (date_trunc('month', period_start) + interval '1 month - 1 day')::date), 2, 'each year''s first period is June 16 to June 30');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('mid') and period_start > period_end), 0, 'no period is inverted');

-- short first year (incorporated 45 days into the calendar year): starts on the incorporation date
select is((select start_date from ledger.fiscal_years where corporation_id = tests.corp('short') order by start_date limit 1),
          (date_trunc('year', (now() at time zone 'America/Toronto')::date) + interval '45 days')::date, 'the first year starts on the incorporation date');
select is((select period_start from ledger.fiscal_periods where corporation_id = tests.corp('short') order by period_start limit 1),
          (date_trunc('year', (now() at time zone 'America/Toronto')::date) + interval '45 days')::date, 'and its first period is a partial month starting there');
select is((select count(*)::int from ledger.fiscal_years where corporation_id = tests.corp('short')), 2, 'the short first year is followed by one full year');

-- the chart: system keys are unique, GIFI codes are empty until verified, and a user cannot delete a system account
select is((select count(*)::int from ledger.accounts a where a.corporation_id = tests.corp('dec') and a.gifi_code is not null and not exists (select 1 from ref.gifi_account_defaults d where d.gifi_code = a.gifi_code and ((d.match_kind = 'system_key' and d.match_value = a.system_key) or (d.match_kind = 'account_name' and d.match_value = a.name)))), 0, 'a seeded GIFI code is only ever one from the verified defaults table (RC4088 Rev.23, checked 2026-11-15)');
select is((select count(distinct system_key)::int from ledger.accounts where corporation_id = tests.corp('dec') and is_system), 38, 'the 38 system keys are distinct');
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('dec') and normal_side = 'credit' and account_type = 'asset'), 1, 'accumulated amortization is the one contra asset (credit normal side)');
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('dec') and account_type in ('asset', 'expense') and normal_side <> 'debit' and not is_contra), 0, 'assets and expenses are debit-normal unless contra');

-- provisioning twice changes nothing
select ledger.provision_corporation(tests.corp('dec'), tests.ws('C'), 12, 31, 'America/Toronto', null);
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('dec') and is_system), 38, 'provisioning is idempotent for the chart');
select is((select count(*)::int from ledger.fiscal_years where corporation_id = tests.corp('dec')), 2, 'and for the calendar');

-- bounds
select throws_ok(format($f$select ledger.generate_fiscal_year(%L, %L, '2090-01-01', '2091-06-01')$f$, tests.corp('dec'), tests.ws('C')), '22023', null, 'a fiscal year longer than 366 days is refused');

select * from finish();
rollback;
