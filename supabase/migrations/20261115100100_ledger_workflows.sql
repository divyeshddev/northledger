-- Phase 2b / 3 of 3: the workflow schema skeleton for the ledger: the actor gate, lock / unlock / relock,
-- close / reopen fiscal year, and fiscal year generation.
-- Design: docs/financial-model/ACCOUNTING-MODEL.md §4, §5; DECISIONS D-64 to D-72.
--
-- Pattern for every workflow.* function (the template Phase 3+ copies):
--   * SECURITY DEFINER, owned by nl_workflow (so the Data API guards pass), search_path = '', EXECUTE for service_role only;
--   * takes (p_actor_user_id, p_corporation_id, ...), calls private.workflow_gate() FIRST: it re-verifies, in SQL, that the
--     actor is a member holding the capability in that corporation (write capabilities are empty for suspended, closed or
--     lapsed workspaces), and announces the actor for attribution;
--   * does its work in ONE transaction (row locks, state checks, post_entry, source row update, audit).
-- Nothing in this file is reachable by `authenticated` or `anon`. The API layer has already checked the role; the database
-- re-checks it because the secret key can call any function it is granted.

grant create on schema private, workflow, ledger to nl_workflow;
grant create on schema private to nl_definer;
grant select on public.corporations to nl_definer;

-- ── the actor gate (nl_definer: reads membership, no row-level help needed beyond its explicit grants) ──
create function private.workflow_gate(p_actor uuid, p_corporation uuid, p_capability text)
returns table (workspace_id uuid, fiscal_year_end_month integer, fiscal_year_end_day integer, timezone text)
language plpgsql security definer set search_path = '' as $$
begin
  -- Read-only states (suspended, closed, lapsed) are enforced by user_corporations_with for WRITE capabilities only; a gate
  -- called with a read capability would silently skip them, so a workflow must name a write capability.
  if not exists (select 1 from ref.role_capabilities rc where rc.capability = p_capability and rc.is_write) then
    raise exception 'a workflow gate needs a write capability, not %', p_capability using errcode = '22023';
  end if;
  if p_actor is null or p_corporation is null
     or not (p_corporation = any (private.user_corporations_with(p_actor, 'corporation.read'))) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if not (p_corporation = any (private.user_corporations_with(p_actor, p_capability))) then
    raise exception 'You do not have permission to do this, or the workspace is read-only.' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('app.actor_id', p_actor::text, true);
  return query
    select c.workspace_id, c.fiscal_year_end_month::integer, c.fiscal_year_end_day::integer, c.timezone
    from public.corporations c where c.id = p_corporation;
end $$;

-- Tells the workspace Owner that something they should know about happened (Review 4 / ACCOUNTING §4 rule 2).
create function private.notify_workspace_owner(p_workspace uuid, p_corporation uuid, p_kind text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, workspace_id, corporation_id, kind, title, body)
  select wm.user_id, p_workspace, p_corporation, p_kind, p_title, p_body
  from public.workspace_members wm
  where wm.workspace_id = p_workspace and wm.role = 'owner' and wm.status = 'active';
end $$;
grant execute on function private.workflow_gate(uuid, uuid, text), private.notify_workspace_owner(uuid, uuid, text, text, text)
  to nl_workflow;
alter function private.workflow_gate(uuid, uuid, text) owner to nl_definer;
alter function private.notify_workspace_owner(uuid, uuid, text, text, text) owner to nl_definer;

-- ── one implementation of "change a period's lock state" (used by lock, unlock, relock, close, reopen) ──
-- The row lock (FOR UPDATE) is taken first, in its own statement; the trial-balance snapshot is computed in a LATER
-- statement, so it includes every post that was waiting on or finished before the lock (READ COMMITTED snapshot per statement).
create function ledger.set_period_lock(
  p_actor uuid, p_corporation uuid, p_workspace uuid, p_period uuid, p_lock boolean, p_source text, p_reason text,
  p_notify boolean default false
) returns uuid language plpgsql set search_path = '' as $$
declare
  v_period ledger.fiscal_periods;
  v_year_status text;
  v_action text;
  v_snapshot jsonb;
  v_debit numeric(19,2);
  v_credit numeric(19,2);
  v_event uuid;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_period from ledger.fiscal_periods fp where fp.corporation_id = p_corporation and fp.id = p_period for update;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  select fy.status into v_year_status from ledger.fiscal_years fy
   where fy.corporation_id = p_corporation and fy.id = v_period.fiscal_year_id;
  if p_lock then
    if v_period.status = 'locked' then
      raise exception 'This period is already locked.' using errcode = '23505';
    end if;
    v_action := case when exists (select 1 from ledger.period_lock_events e
                                  where e.corporation_id = p_corporation and e.fiscal_period_id = p_period)
                     then 'relock' else 'lock' end;
    update ledger.fiscal_periods
       set status = 'locked', lock_source = p_source, locked_by = p_actor, locked_at = pg_catalog.now(), lock_reason = v_reason
     where corporation_id = p_corporation and id = p_period;
  else
    if v_period.status = 'open' then
      raise exception 'This period is not locked.' using errcode = '23505';
    end if;
    if v_year_status = 'closed' then
      raise exception 'The fiscal year is closed. Reopen the latest closed year first.' using errcode = 'NL011';
    end if;
    if v_reason is null or char_length(v_reason) < 5 then
      raise exception 'Give a reason of at least 5 characters to unlock a period.' using errcode = '22023';
    end if;
    v_action := 'unlock';
    update ledger.fiscal_periods
       set status = 'open', lock_source = null, locked_by = null, locked_at = null, lock_reason = null
     where corporation_id = p_corporation and id = p_period;
  end if;
  v_snapshot := ledger.period_snapshot(p_corporation, p_period);   -- a separate, later statement
  select coalesce(sum((e ->> 'cumulative_debit')::numeric), 0), coalesce(sum((e ->> 'cumulative_credit')::numeric), 0)
    into v_debit, v_credit from pg_catalog.jsonb_array_elements(v_snapshot) e;
  insert into ledger.period_lock_events (workspace_id, corporation_id, fiscal_period_id, action, actor_user_id, reason, source,
      trial_balance, total_debit, total_credit)
  values (p_workspace, p_corporation, p_period, v_action, p_actor, v_reason, p_source, v_snapshot, v_debit, v_credit)
  returning id into v_event;
  perform audit.write(p_actor, 'user', p_workspace, p_corporation, 'period.' || v_action, 'fiscal_period', p_period::text,
    null, pg_catalog.jsonb_build_object('period_start', v_period.period_start, 'period_end', v_period.period_end,
    'source', p_source, 'reason', v_reason));
  if p_notify and v_action = 'unlock' then
    perform private.notify_workspace_owner(p_workspace, p_corporation, 'period.unlocked',
      'A locked period was unlocked',
      'The period ' || v_period.period_start || ' to ' || v_period.period_end || ' was unlocked. Reason: ' || v_reason
      || '. Unlocking does not change what was filed with CRA. Take advice from a certified CPA.');
  end if;
  return v_event;
end $$;

-- ── lock / unlock / relock ───────────────────────────────────────────────────────────────
create function workflow.lock_period(p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid, p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'period.lock') g;
  return ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, p_period_id, true, 'manual', p_reason);
end $$;

create function workflow.unlock_period(p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'period.unlock') g;
  return ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, p_period_id, false, 'manual', p_reason, true);
end $$;

-- Relock is a lock of a period that was locked before: it needs the lock capability and an earlier unlock event.
create function workflow.relock_period(p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid, p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'period.lock') g;
  if not exists (select 1 from ledger.period_lock_events e where e.corporation_id = p_corporation_id
                 and e.fiscal_period_id = p_period_id and e.action = 'unlock') then
    raise exception 'Only a period that was unlocked can be relocked; use lock_period.' using errcode = '22023';
  end if;
  return ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, p_period_id, true, 'manual', p_reason);
end $$;

-- ── close the fiscal year (R18), ACCOUNTING-MODEL §4 rule 5 ──────────────────────────────
-- One transaction: year row lock, period row locks in date order, unlock the last month if locked, post the closing entry
-- through the ordinary post_entry (no exception anywhere), relock every month, mark the year closed.
create function workflow.close_fiscal_year(
  p_actor_user_id uuid, p_corporation_id uuid, p_fiscal_year_id uuid, p_client_request_id uuid, p_reason text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_prior ledger.fiscal_year_closings;
  v_year ledger.fiscal_years;
  v_last ledger.fiscal_periods;
  v_lines jsonb;
  v_closing uuid := gen_random_uuid();
  v_entry uuid;
  v_period record;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'year.close') g;
  if p_client_request_id is null then
    raise exception 'a request id is required' using errcode = '22023';
  end if;
  select * into v_prior from ledger.fiscal_year_closings c
   where c.corporation_id = p_corporation_id and c.client_request_id = p_client_request_id;
  if found then
    if v_prior.fiscal_year_id = p_fiscal_year_id and v_prior.action = 'close' then
      return v_prior.id;   -- idempotent replay
    end if;
    raise exception 'This request id was already used for a different action.' using errcode = '23505';
  end if;
  select * into v_year from ledger.fiscal_years fy
   where fy.corporation_id = p_corporation_id and fy.id = p_fiscal_year_id for update;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  -- a parallel call with the same request id waited on the year lock above: re-check, so it replays instead of conflicting
  select * into v_prior from ledger.fiscal_year_closings c
   where c.corporation_id = p_corporation_id and c.client_request_id = p_client_request_id;
  if found then
    if v_prior.fiscal_year_id = p_fiscal_year_id and v_prior.action = 'close' then
      return v_prior.id;
    end if;
    raise exception 'This request id was already used for a different action.' using errcode = '23505';
  end if;
  if v_year.status <> 'open' then
    raise exception 'This fiscal year is already closed.' using errcode = '23505';
  end if;
  if exists (select 1 from ledger.fiscal_years fy where fy.corporation_id = p_corporation_id
             and fy.end_date < v_year.start_date and fy.status = 'open') then
    raise exception 'Close the earlier fiscal years first.' using errcode = '22023';
  end if;
  perform fp.id from ledger.fiscal_periods fp
   where fp.corporation_id = p_corporation_id and fp.fiscal_year_id = p_fiscal_year_id order by fp.period_start for update;
  select * into v_last from ledger.fiscal_periods fp
   where fp.corporation_id = p_corporation_id and fp.fiscal_year_id = p_fiscal_year_id order by fp.period_start desc limit 1;
  if v_last.id is null or v_last.period_end <> v_year.end_date then
    raise exception 'The fiscal year has no complete set of periods.' using errcode = '22023';
  end if;
  if v_last.status = 'locked' then
    perform ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, v_last.id, false, 'year_close',
      'Year-end close: unlocking the last month to post the closing entry');
  end if;

  v_lines := ledger.closing_lines(p_corporation_id, p_fiscal_year_id);   -- after every lock is held
  insert into ledger.fiscal_year_closings (id, workspace_id, corporation_id, fiscal_year_id, action, client_request_id, reason, created_by)
    values (v_closing, v_ws, p_corporation_id, p_fiscal_year_id, 'close', p_client_request_id, p_reason, p_actor_user_id);
  if pg_catalog.jsonb_array_length(v_lines) >= 2 then
    v_entry := ledger.post_entry(p_corporation_id, v_year.end_date, 'closing', 'fiscal_year_closing', v_closing, 'close',
      p_corporation_id::text || ':fiscal_year_closing:' || v_closing::text || ':close', v_lines,
      'Year-end close', 'year_end_close', 1);
  end if;
  for v_period in select fp.id from ledger.fiscal_periods fp
                   where fp.corporation_id = p_corporation_id and fp.fiscal_year_id = p_fiscal_year_id
                     and fp.status = 'open' order by fp.period_start loop
    perform ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, v_period.id, true, 'year_close', 'Year-end close');
  end loop;
  update ledger.fiscal_years
     set status = 'closed', closing_entry_id = v_entry, closed_by = p_actor_user_id, closed_at = pg_catalog.now()
   where corporation_id = p_corporation_id and id = p_fiscal_year_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'fiscal_year.closed', 'fiscal_year', p_fiscal_year_id::text,
    null, pg_catalog.jsonb_build_object('closing_entry_id', v_entry, 'start_date', v_year.start_date, 'end_date', v_year.end_date));
  return v_closing;
end $$;

-- Reopen a closed year (reason required): the same mechanism in reverse. The closing entry is reversed by a new entry dated at
-- the year end; months stay locked afterwards, each is unlocked on its own (with a reason) when needed. By DEFAULT only the
-- latest closed year can be reopened; an EARLIER closed year needs the explicit p_allow_earlier_year = true (owner decision:
-- closed stays the default, reopening the past is an option). Later years' closing entries stay valid: each closes only its own
-- year's revenue and expense. The Owner is notified and the audit row records that an earlier year was reopened.
create function workflow.reopen_fiscal_year(
  p_actor_user_id uuid, p_corporation_id uuid, p_fiscal_year_id uuid, p_client_request_id uuid, p_reason text,
  p_allow_earlier_year boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_prior ledger.fiscal_year_closings;
  v_year ledger.fiscal_years;
  v_last ledger.fiscal_periods;
  v_closing uuid := gen_random_uuid();
  v_old_entry uuid;
  v_lines jsonb;
  v_earlier boolean;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'year.close') g;
  if p_client_request_id is null then
    raise exception 'a request id is required' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Give a reason of at least 5 characters to reopen a fiscal year.' using errcode = '22023';
  end if;
  select * into v_prior from ledger.fiscal_year_closings c
   where c.corporation_id = p_corporation_id and c.client_request_id = p_client_request_id;
  if found then
    if v_prior.fiscal_year_id = p_fiscal_year_id and v_prior.action = 'reopen' then
      return v_prior.id;
    end if;
    raise exception 'This request id was already used for a different action.' using errcode = '23505';
  end if;
  select * into v_year from ledger.fiscal_years fy
   where fy.corporation_id = p_corporation_id and fy.id = p_fiscal_year_id for update;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  select * into v_prior from ledger.fiscal_year_closings c
   where c.corporation_id = p_corporation_id and c.client_request_id = p_client_request_id;
  if found then
    if v_prior.fiscal_year_id = p_fiscal_year_id and v_prior.action = 'reopen' then
      return v_prior.id;
    end if;
    raise exception 'This request id was already used for a different action.' using errcode = '23505';
  end if;
  if v_year.status <> 'closed' then
    raise exception 'This fiscal year is not closed.' using errcode = '23505';
  end if;
  v_earlier := exists (select 1 from ledger.fiscal_years fy where fy.corporation_id = p_corporation_id
                       and fy.start_date > v_year.start_date and fy.status = 'closed');
  if v_earlier and not coalesce(p_allow_earlier_year, false) then
    raise exception 'Only the latest closed fiscal year is reopened by default. To reopen an earlier year, confirm it explicitly (p_allow_earlier_year).'
      using errcode = '22023';
  end if;
  perform fp.id from ledger.fiscal_periods fp
   where fp.corporation_id = p_corporation_id and fp.fiscal_year_id = p_fiscal_year_id order by fp.period_start for update;
  select * into v_last from ledger.fiscal_periods fp
   where fp.corporation_id = p_corporation_id and fp.fiscal_year_id = p_fiscal_year_id order by fp.period_start desc limit 1;
  v_old_entry := v_year.closing_entry_id;

  update ledger.fiscal_years
     set status = 'open', closing_entry_id = null, closed_by = null, closed_at = null
   where corporation_id = p_corporation_id and id = p_fiscal_year_id;
  perform ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, v_last.id, false, 'year_close', p_reason, true);
  insert into ledger.fiscal_year_closings (id, workspace_id, corporation_id, fiscal_year_id, action, client_request_id, reason, created_by)
    values (v_closing, v_ws, p_corporation_id, p_fiscal_year_id, 'reopen', p_client_request_id, p_reason, p_actor_user_id);
  if v_old_entry is not null then
    v_lines := ledger.reversal_lines(p_corporation_id, v_old_entry);
    perform ledger.post_entry(p_corporation_id, v_year.end_date, 'reversal', 'fiscal_year_closing', v_closing, 'reopen',
      p_corporation_id::text || ':fiscal_year_closing:' || v_closing::text || ':reopen', v_lines,
      'Reopening: reversal of the year-end close', 'year_end_close', 1, v_old_entry);
  end if;
  perform ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, v_last.id, true, 'year_close', p_reason);
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'fiscal_year.reopened', 'fiscal_year', p_fiscal_year_id::text,
    null, pg_catalog.jsonb_build_object('reversed_entry_id', v_old_entry, 'reason', p_reason, 'earlier_year', v_earlier));
  if v_earlier then
    perform private.notify_workspace_owner(v_ws, p_corporation_id, 'fiscal_year.reopened_earlier',
      'An earlier closed fiscal year was reopened',
      'The fiscal year ' || v_year.start_date || ' to ' || v_year.end_date || ' was reopened although later years are closed. Reason: '
      || p_reason || '. Take advice from a certified CPA before changing a prior year.');
  end if;
  return v_closing;
end $$;

-- ── extend the fiscal calendar (new corporations get two years from the provisioning trigger) ──
create function workflow.generate_fiscal_year(
  p_actor_user_id uuid, p_corporation_id uuid, p_start_date date, p_end_date date default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ctx record;
  v_year uuid;
begin
  select * into v_ctx from private.workflow_gate(p_actor_user_id, p_corporation_id, 'corporation.operational_settings') g;
  if p_start_date is null then
    raise exception 'a start date is required' using errcode = '22023';
  end if;
  v_year := ledger.generate_fiscal_year(p_corporation_id, v_ctx.workspace_id, p_start_date,
    coalesce(p_end_date, ledger.year_end_on_or_after(p_start_date, v_ctx.fiscal_year_end_month, v_ctx.fiscal_year_end_day)));
  perform audit.write(p_actor_user_id, 'user', v_ctx.workspace_id, p_corporation_id, 'fiscal_year.generated', 'fiscal_year',
    v_year::text, null, pg_catalog.jsonb_build_object('start_date', p_start_date, 'end_date', p_end_date));
  return v_year;
end $$;

-- ── ownership and grants ─────────────────────────────────────────────────────────────────
grant execute on function
  workflow.lock_period(uuid, uuid, uuid, text), workflow.unlock_period(uuid, uuid, uuid, text),
  workflow.relock_period(uuid, uuid, uuid, text),
  workflow.close_fiscal_year(uuid, uuid, uuid, uuid, text), workflow.reopen_fiscal_year(uuid, uuid, uuid, uuid, text, boolean),
  workflow.generate_fiscal_year(uuid, uuid, date, date)
  to service_role;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where ((n.nspname = 'ledger') or (n.nspname = 'workflow' and p.proname in
                 ('lock_period', 'unlock_period', 'relock_period', 'close_fiscal_year', 'reopen_fiscal_year', 'generate_fiscal_year')))
             and pg_get_userbyid(p.proowner) = 'postgres' loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;

revoke create on schema private, workflow, ledger from nl_workflow;
revoke create on schema private from nl_definer;
