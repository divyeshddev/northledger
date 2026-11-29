-- Phase 7 operations: the lapse job records every run, a failing run is a row rather than an error, and nobody but the
-- owner role of the job can run it or read the table.
begin;
select no_plan();
select tests.build_world();

select lives_ok($$select private.run_lapse_overdue_job()$$, 'the job runs');
select is((select ok from ops.job_runs where job_name = 'lapse_overdue_subscriptions' order by id desc limit 1), true, 'a run is recorded as ok');
select is((select affected from ops.job_runs order by id desc limit 1), 0, 'nothing lapsed with no overdue subscriptions');

-- a failure is recorded, not raised (a grace period outside 0 to 90 days is refused by the lapse function)
select lives_ok($$select private.run_lapse_overdue_job(interval '-1 day')$$, 'a failing job does not raise');
select is((select ok from ops.job_runs order by id desc limit 1), false, 'the failure is recorded');
select ok((select error from ops.job_runs order by id desc limit 1) like '%grace period%', 'with the database message');

-- old rows are pruned
insert into ops.job_runs (job_name, started_at, finished_at, ok, affected) values ('old', now() - interval '91 days', now() - interval '91 days', true, 0);
select private.run_lapse_overdue_job();
select is((select count(*)::int from ops.job_runs where job_name = 'old'), 0, 'runs older than 90 days are removed');

select tests.login_as(tests.u('alice'));
select throws_ok($$select * from ops.job_runs$$, '42501', null, 'a tenant user cannot read the table');
select throws_ok($$select private.run_lapse_overdue_job()$$, '42501', null, 'a tenant user cannot run the job');
select tests.logout();
select tests.login_as_service();
select throws_ok($$select * from ops.job_runs$$, '42501', null, 'the service role cannot read the table');
select tests.logout();
select * from finish();
rollback;
