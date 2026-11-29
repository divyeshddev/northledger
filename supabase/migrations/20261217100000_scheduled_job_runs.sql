-- Phase 7 / operations: a record of each scheduled run, and the grace-period lapse job (DECISIONS D-127, D-141).
--
--  * ops.job_runs: one row per run of a scheduled job. Written only by the job wrapper (which runs as the cron owner),
--    read only through the platform-staff workflow functions. Holds no tenant data and no stack traces: the error text is the
--    database's message, cut to 300 characters.
--  * private.run_lapse_overdue_job(grace): calls workflow.lapse_overdue_subscriptions() with the default grace period (the
--    optional argument exists for tests; the schedule passes none), records the
--    outcome, and never raises (a failing job must not break pg_cron's own bookkeeping; the failure is a row). Runs hourly.
--    It is SECURITY INVOKER and meant to be run by pg_cron as the postgres role; no API role can execute it.
create table ops.job_runs (
  id          bigint generated always as identity primary key,
  job_name    text not null check (char_length(job_name) between 1 and 80),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  ok          boolean,
  affected    integer,
  error       text check (error is null or char_length(error) <= 300),
  check ((finished_at is null) = (ok is null))
);
create index job_runs_started_idx on ops.job_runs (started_at desc);
create index job_runs_job_idx on ops.job_runs (job_name, started_at desc);
alter table ops.job_runs enable row level security;
alter table ops.job_runs force row level security;
revoke all on ops.job_runs from public, anon, authenticated, service_role;
grant select on ops.job_runs to nl_definer;
create policy job_runs_definer on ops.job_runs for select to nl_definer using (true);
insert into ref.table_classes (table_name, class) values ('ops.job_runs', 'ops');

create function private.run_lapse_overdue_job(p_grace interval default null) returns void
language plpgsql set search_path = '' as $$
declare v_id bigint; v_n integer;
begin
  insert into ops.job_runs (job_name) values ('lapse_overdue_subscriptions') returning id into v_id;
  begin
    v_n := case when p_grace is null then workflow.lapse_overdue_subscriptions() else workflow.lapse_overdue_subscriptions(p_grace) end;
    update ops.job_runs set finished_at = now(), ok = true, affected = v_n where id = v_id;
  exception when others then
    update ops.job_runs set finished_at = now(), ok = false, error = pg_catalog.left(sqlerrm, 300) where id = v_id;
  end;
  delete from ops.job_runs where started_at < now() - interval '90 days';
end $$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform private.register_cron_job('nl-lapse-overdue-subscriptions', '23 * * * *', 'select private.run_lapse_overdue_job()');
  end if;
end $$;
