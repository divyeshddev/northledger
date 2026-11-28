-- Phase 7: tasks (tenancy, roles, assignee) and the reminder scheduler (idempotent, local time, recipients).
begin;
select no_plan();
select tests.build_world();
update public.corporations set timezone = 'America/Toronto' where id = tests.corp('A1');
create function pg_temp.at(p_day date, p_hour integer) returns timestamptz language sql as $$
  select (p_day + p_hour * interval '1 hour') at time zone 'America/Toronto' $$;
grant execute on function pg_temp.at(date, integer) to public;

-- roles and tenancy ---------------------------------------------------------------------------------------------------
select tests.login_as(tests.u('dave'));
select lives_ok($$insert into public.tasks (corporation_id, title, due_date, remind_days_before) values (tests.corp('A1'), 'Call client', date '2030-03-10', 2)$$, 'a Bookkeeper creates a task');
select tests.logout();
select tests.login_as(tests.u('erin'));
select throws_ok($$insert into public.tasks (corporation_id, title) values (tests.corp('A1'), 'Nope')$$, '42501', null, 'a Viewer cannot create a task');
select is((select count(*) from public.tasks)::integer, 1, 'a Viewer can read tasks');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*) from public.tasks)::integer, 0, 'another workspace sees nothing');
select tests.logout();
select tests.login_as(tests.u('dave'));
select throws_ok($$insert into public.tasks (corporation_id, title, assigned_to) values (tests.corp('A1'), 'x', tests.u('bob'))$$, '23503', null, 'the assignee must belong to the corporation');
select throws_ok($$insert into public.tasks (corporation_id, title, source, source_key) values (tests.corp('A1'), 'x', 'system', 'k')$$, '42501', null, 'a person cannot set source columns');
select tests.logout();

-- scheduler (pg_cron runs as postgres) --------------------------------------------------------------------------------
set local role postgres;
delete from public.notifications;
update public.tasks set assigned_to = null;
-- 2030-03-08 08:00 Toronto: reminder window opens (due 03-10, 2 days before); no assignee, so the workspace owner is told
select is(private.send_task_reminders(pg_temp.at(date '2030-03-08', 6)), 0, 'nothing is sent before 07:00 local time');
select is(private.send_task_reminders(pg_temp.at(date '2030-03-07', 9)), 0, 'nothing is sent before the reminder window');
select is(private.send_task_reminders(pg_temp.at(date '2030-03-08', 8)), 1, 'the reminder is sent in the window');
select is((select count(*)::integer from public.notifications where kind = 'task_reminder' and user_id = tests.u('alice')), 1, 'the workspace Owner is notified when nobody is assigned');
select is(private.send_task_reminders(pg_temp.at(date '2030-03-08', 9)), 0, 'a second run the same day sends nothing (idempotent)');
select is(private.send_task_reminders(pg_temp.at(date '2030-03-09', 9)), 0, 'and so does the next day');
-- overdue, assigned to a member
update public.tasks set assigned_to = tests.u('dave');
select is(private.send_task_reminders(pg_temp.at(date '2030-03-11', 9)), 1, 'an overdue task is notified once');
select is((select count(*)::integer from public.notifications where kind = 'task_overdue' and user_id = tests.u('dave')), 1, 'the assignee gets the overdue notice');
select is(private.send_task_reminders(pg_temp.at(date '2030-03-12', 9)), 0, 'not again the next day');
-- a done task is never notified; moving the due date re-arms both
update public.tasks set due_date = date '2030-04-10';
select is((select reminded_for_date is null and overdue_notified_on is null from public.tasks), true, 'a new due date re-arms the reminders');
update public.tasks set status = 'done';
select is(private.send_task_reminders(pg_temp.at(date '2030-04-20', 9)), 0, 'a done task is not notified');
select tests.login_as_service();
select throws_ok($$select private.send_task_reminders()$$, '42501', null, 'the service role cannot call the scheduler function');
select * from finish();
rollback;
