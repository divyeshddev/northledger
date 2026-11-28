-- Phase 7 / scheduler and notifications (DECISIONS D-14): pg_cron enqueues work inside the database; no secret leaves it.
--
--  * private.send_task_reminders(p_now): one notification per task reminder and per overdue task, idempotent, bounded batch.
--    "Today" is each corporation's own local date; nothing is sent before 07:00 local time.
--  * private.register_cron_job(name, schedule, command): idempotent registration helper. It does nothing when pg_cron is not
--    installed, so a database without the extension (or a restore into a plain Postgres) still migrates. The billing
--    thread registers lapse_overdue_subscriptions(grace) through this helper.
--  * Recipients: the assignee when there is one; otherwise the workspace Owners. A recipient is never chosen from another
--    workspace (the task row decides the workspace).

grant create on schema private, public to nl_definer;

alter table public.tasks add column overdue_notified_on date;   -- written only by the scheduler; not granted to authenticated

-- a changed due date is reminded (and flagged overdue) again
create or replace function private.tasks_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' then
    new.completed_at := case when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at else now() end;
  else
    new.completed_at := null;
  end if;
  if tg_op = 'UPDATE' and (new.due_date is distinct from old.due_date
                           or new.remind_days_before is distinct from old.remind_days_before) then
    new.reminded_for_date := null;
  end if;
  if tg_op = 'UPDATE' and new.due_date is distinct from old.due_date then
    new.overdue_notified_on := null;
  end if;
  return new;
end $$;

grant select, update (reminded_for_date, overdue_notified_on) on public.tasks to nl_definer;
create policy tasks_definer_select on public.tasks for select to nl_definer using (true);
create policy tasks_definer_update on public.tasks for update to nl_definer using (true) with check (true);

create function private.send_task_reminders(p_now timestamptz default now(), p_limit integer default 1000)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select t.id, t.workspace_id, t.corporation_id, t.title, t.due_date, t.assigned_to,
           (t.due_date < (p_now at time zone c.timezone)::date and t.overdue_notified_on is null) as send_overdue,
           (p_now at time zone c.timezone)::date as local_today
    from public.tasks t
    join public.corporations c on c.id = t.corporation_id
    where t.status in ('open', 'in_progress')
      and t.due_date is not null
      and extract(hour from (p_now at time zone c.timezone)) >= 7
      and ((t.remind_days_before is not null and t.reminded_for_date is null
            and t.due_date - t.remind_days_before <= (p_now at time zone c.timezone)::date)
           or (t.due_date < (p_now at time zone c.timezone)::date and t.overdue_notified_on is null))
    order by t.due_date, t.id
    for update of t skip locked
    limit p_limit
  loop
    insert into public.notifications (user_id, workspace_id, corporation_id, kind, title, body)
    select u.user_id, r.workspace_id, r.corporation_id,
           case when r.send_overdue then 'task_overdue' else 'task_reminder' end,
           left(case when r.send_overdue then 'Overdue: ' else 'Due ' || to_char(r.due_date, 'YYYY-MM-DD') || ': ' end || r.title, 200),
           null
    from (
      select r.assigned_to as user_id where r.assigned_to is not null
      union
      select wm.user_id from public.workspace_members wm
      where r.assigned_to is null and wm.workspace_id = r.workspace_id and wm.role = 'owner' and wm.status = 'active'
    ) u;

    if r.send_overdue then
      update public.tasks set overdue_notified_on = r.local_today, reminded_for_date = coalesce(reminded_for_date, due_date)
      where id = r.id;
    else
      update public.tasks set reminded_for_date = r.due_date where id = r.id;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create function private.register_cron_job(p_name text, p_schedule text, p_command text) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule(p_name, p_schedule, p_command);   -- upserts by job name
  else
    raise notice 'pg_cron is not installed; job % was not scheduled', p_name;
  end if;
end $$;

grant execute on function private.send_task_reminders(timestamptz, integer), private.register_cron_job(text, text, text) to postgres;
alter function private.send_task_reminders(timestamptz, integer) owner to nl_definer;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron could not be installed (%); jobs are not scheduled', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform private.register_cron_job('nl-task-reminders', '7 * * * *', 'select private.send_task_reminders()');
  end if;
end $$;

revoke create on schema private, public from nl_definer;
