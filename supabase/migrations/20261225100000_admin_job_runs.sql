-- Phase 7 / operations: platform staff can read the scheduled-job record (DECISIONS D-142).
-- Metadata only: job name, times, outcome, rows affected and the database's own error text (already cut to 300 characters).
-- Staff identity is re-checked inside the function; no tenant data is read.
grant create on schema workflow to nl_definer;

create function workflow.admin_job_runs(p_staff_user_id uuid, p_limit integer)
returns table (id bigint, job_name text, started_at timestamptz, finished_at timestamptz, ok boolean, affected integer, error text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(p_staff_user_id);
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'Choose 1 to 200 rows.' using errcode = '22023';
  end if;
  return query
    select r.id, r.job_name, r.started_at, r.finished_at, r.ok, r.affected, r.error
      from ops.job_runs r order by r.started_at desc, r.id desc limit p_limit;
end $$;
grant execute on function workflow.admin_job_runs(uuid, integer) to service_role;
alter function workflow.admin_job_runs(uuid, integer) owner to nl_definer;
revoke create on schema workflow from nl_definer;
