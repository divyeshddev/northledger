-- Phase 4: vehicles, the mileage log (odometer validation), per-km reimbursement (R10), tenancy and roles.
begin;
select no_plan();
select tests.build_world();
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.bal(p_corp uuid, p_key text) returns numeric language sql security definer as $$
  select coalesce(sum(l.debit - l.credit), 0) from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id where l.corporation_id = p_corp and a.system_key = p_key $$;
create function pg_temp.rate(p_date date) returns uuid language sql security definer as $$ select id from ref.vehicle_rate_rules where region = 'provinces' and p_date between effective_from and coalesce(effective_to, date '9999-12-31') $$;
grant execute on function pg_temp.d(integer), pg_temp.bal(uuid, text), pg_temp.rate(date) to public;
create temp table rate_t as select id, round(350 * rate_first, 2) as amt350, round(999 * rate_first, 2) as amt999 from ref.vehicle_rate_rules where region = 'provinces' and pg_temp.d(0) between effective_from and coalesce(effective_to, date '9999-12-31');
grant select on rate_t to public;
insert into public.shareholders (id, corporation_id, name) values (md5('s1')::uuid, tests.corp('A1'), 'Owner One');
select tests.login_as_service();
create temp table v1 as select workflow.save_vehicle(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('name', 'Civic', 'ownership', 'personal', 'owner_shareholder_id', md5('s1')::uuid)) as id;
create temp table v2 as select workflow.save_vehicle(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('name', 'Van', 'ownership', 'corporation')) as id;
select throws_ok($$select workflow.save_vehicle(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('name', 'No owner', 'ownership', 'personal'))$$, '23514', null, 'a personal vehicle needs its owner');
select throws_ok($$select workflow.save_vehicle(tests.u('erin'), tests.corp('A1'), null, jsonb_build_object('name', 'x', 'ownership', 'other'))$$, '42501', null, 'a Viewer cannot add a vehicle');
create temp table l1 as select workflow.save_mileage_log(tests.u('dave'), tests.corp('A1'), null, jsonb_build_object('vehicle_id', (select id from v1), 'log_date', pg_temp.d(0), 'odometer_start', '1000', 'odometer_end', '1400', 'business_km', '300', 'purpose', 'Client site')) as id;
select throws_ok($$select workflow.save_mileage_log(tests.u('dave'), tests.corp('A1'), null, jsonb_build_object('vehicle_id', (select id from v1), 'log_date', pg_temp.d(0) + 1, 'odometer_start', '1300', 'odometer_end', '1500', 'business_km', '10'))$$, '22023', null, 'overlapping odometer readings are refused');
select throws_ok($$select workflow.save_mileage_log(tests.u('dave'), tests.corp('A1'), null, jsonb_build_object('vehicle_id', (select id from v1), 'log_date', pg_temp.d(0) - 5, 'odometer_start', '2000', 'odometer_end', '2100', 'business_km', '10'))$$, '22023', null, 'an earlier date with a later odometer is refused');
select throws_ok($$select workflow.save_mileage_log(tests.u('dave'), tests.corp('A1'), null, jsonb_build_object('vehicle_id', (select id from v1), 'log_date', pg_temp.d(0) + 1, 'odometer_start', '1400', 'odometer_end', '1450', 'business_km', '60'))$$, '23514', null, 'business km cannot exceed the distance');
select lives_ok($$select workflow.save_mileage_log(tests.u('dave'), tests.corp('A1'), null, jsonb_build_object('vehicle_id', (select id from v1), 'log_date', pg_temp.d(0) + 2, 'odometer_start', '1400', 'odometer_end', '1450', 'business_km', '50', 'purpose', 'Meeting'))$$, 'the next trip continues the odometer');
select throws_ok($$select workflow.reimburse_mileage(tests.u('dave'), tests.corp('A1'), (select id from v2), pg_temp.d(0), pg_temp.d(0) + 5, 350, 0, (select id from rate_t), 255.50, md5('rv2')::uuid, '[]'::jsonb)$$, '22023', null, 'a corporation-owned vehicle gets no per-km allowance');
-- 350 business km, none earlier in the year: all at the first-tier rate
create function pg_temp.allowance_lines(p_amount numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('system_key', 'vehicle_allowance', 'debit', p_amount), jsonb_build_object('system_key', 'shareholder_loan:' || md5('s1')::uuid, 'credit', p_amount, 'shareholder_id', md5('s1')::uuid)) $$;
grant execute on function pg_temp.allowance_lines(numeric) to public;
select throws_ok($$select workflow.reimburse_mileage(tests.u('dave'), tests.corp('A1'), (select id from v1), pg_temp.d(0), pg_temp.d(0) + 5, 350, 0, (select id from rate_t), 1.00, md5('rv-low')::uuid, pg_temp.allowance_lines(1.00))$$, 'NL013', null, 'an allowance below what the rates allow is refused by the verifier');
select throws_ok($$select workflow.reimburse_mileage(tests.u('dave'), tests.corp('A1'), (select id from v1), pg_temp.d(0), pg_temp.d(0) + 5, 999, 0, (select id from rate_t), (select amt999 from rate_t), md5('rv-km')::uuid, pg_temp.allowance_lines((select amt999 from rate_t)))$$, '40001', null, 'kilometres that no longer match the trips are refused (reload)');
create temp table rb as select workflow.reimburse_mileage(tests.u('dave'), tests.corp('A1'), (select id from v1), pg_temp.d(0), pg_temp.d(0) + 5, 350, 0, (select id from rate_t), (select amt350 from rate_t), md5('rv1')::uuid, pg_temp.allowance_lines((select amt350 from rate_t))) as id;
select is((select workflow.reimburse_mileage(tests.u('dave'), tests.corp('A1'), (select id from v1), pg_temp.d(0), pg_temp.d(0) + 5, 350, 0, (select id from rate_t), (select amt350 from rate_t), md5('rv1')::uuid, pg_temp.allowance_lines((select amt350 from rate_t)))), (select id from rb), 'the same request id replays');
select throws_ok($$select workflow.reimburse_mileage(tests.u('dave'), tests.corp('A1'), (select id from v1), pg_temp.d(0), pg_temp.d(0) + 5, 350, 0, (select id from rate_t), (select amt350 from rate_t), md5('rv2b')::uuid, pg_temp.allowance_lines((select amt350 from rate_t)))$$, '22023', null, 'trips already reimbursed cannot be reimbursed twice');
select tests.logout();
select is(pg_temp.bal(tests.corp('A1'), 'vehicle_allowance'), (select amt350 from rate_t), 'the allowance is a vehicle expense');
select is((select sum(credit - debit) from public.shareholder_loan_statement where shareholder_id = md5('s1')::uuid), (select amt350 from rate_t), 'credited to the shareholder loan statement');
select is((select count(*)::int from public.mileage_logs where reimbursement_id = (select id from rb)), 2, 'both trips are marked reimbursed');
select is((select business_use_percent from public.mileage_annual where vehicle_id = (select id from v1)), '77.78', 'annual business use is 350 of 450 km');
select throws_ok($$set local role nl_workflow; update public.mileage_logs set business_km = 1 where reimbursement_id is not null$$, '42501', null, 'a reimbursed trip cannot be changed');
reset role;
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance sums to zero');
select tests.login_as(tests.u('erin'));
select cmp_ok((select count(*) from public.mileage_logs where corporation_id = tests.corp('A1')), '>=', 2::bigint, 'a Viewer reads the mileage log');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.mileage_logs where corporation_id = tests.corp('A1')), 0, 'another workspace sees no trips');
select is((select count(*)::int from public.vehicles where corporation_id = tests.corp('A1')), 0, 'and no vehicles');
select tests.logout();
select * from finish();
rollback;
