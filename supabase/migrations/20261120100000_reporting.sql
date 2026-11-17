-- Phase 6: the reporting read layer. Two read-only functions; they change nothing. Every report, the dashboard and every export
-- take their account figures from workflow.report_balances (one query, one implementation); the statements are built from those
-- rows in packages/domain/src/reporting. The actor is re-verified in SQL (private.read_gate, capability report.read).

grant create on schema workflow to nl_workflow;

-- One row per account that has any line up to the end of the window. Amounts are debit minus credit ("net") as decimal text.
--   opening_net  every line dated before p_from
--   debit/credit lines dated inside the window (every entry kind)
--   pl_net       inside the window, closing entries excluded (a closed year still shows its result)
--   closing_net  every line dated up to and including p_to
create function workflow.report_balances(p_actor_user_id uuid, p_corporation_id uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'report.read');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'Choose a period of up to five years that ends on or after its start.' using errcode = '22023';
  end if;
  return coalesce((
    with s as (
      select l.account_id,
             sum(case when l.entry_date < p_from then l.debit - l.credit else 0 end) as opening_net,
             sum(case when l.entry_date >= p_from then l.debit else 0 end) as debit,
             sum(case when l.entry_date >= p_from then l.credit else 0 end) as credit,
             sum(case when l.entry_date >= p_from and e.kind <> 'closing' and e.source_type <> 'fiscal_year_closing' then l.debit - l.credit else 0 end) as pl_net,
             sum(l.debit - l.credit) as closing_net
        from ledger.journal_lines l
        join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
       where l.corporation_id = p_corporation_id and l.entry_date <= p_to
       group by l.account_id)
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'account_id', a.id, 'code', a.code, 'name', a.name, 'account_type', a.account_type, 'is_contra', a.is_contra,
             'gifi_code', a.gifi_code, 'system_key', a.system_key,
             'opening_net', s.opening_net::numeric(19,2)::text, 'debit', s.debit::numeric(19,2)::text, 'credit', s.credit::numeric(19,2)::text,
             'pl_net', s.pl_net::numeric(19,2)::text, 'closing_net', s.closing_net::numeric(19,2)::text) order by a.code)
      from s join ledger.accounts a on a.corporation_id = p_corporation_id and a.id = s.account_id
  ), '[]'::jsonb);
end $$;

-- The lines behind one account figure, with their source, for drill-down. At most 2000 lines are returned; "truncated" says so.
create function workflow.report_general_ledger(p_actor_user_id uuid, p_corporation_id uuid, p_account_id uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_account ledger.accounts; v_opening numeric; v_lines jsonb; v_count integer;
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'report.read');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'Choose a period of up to five years that ends on or after its start.' using errcode = '22023';
  end if;
  select * into v_account from ledger.accounts a where a.corporation_id = p_corporation_id and a.id = p_account_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_opening from ledger.journal_lines l
   where l.corporation_id = p_corporation_id and l.account_id = p_account_id and l.entry_date < p_from;
  select count(*) into v_count from ledger.journal_lines l
   where l.corporation_id = p_corporation_id and l.account_id = p_account_id and l.entry_date between p_from and p_to;
  select coalesce(pg_catalog.jsonb_agg(x.j order by x.entry_date, x.posted_at, x.line_no), '[]'::jsonb) into v_lines from (
    select e.entry_date, e.posted_at, l.line_no, pg_catalog.jsonb_build_object(
             'entry_id', e.id, 'entry_date', e.entry_date, 'line_no', l.line_no, 'description', e.description, 'memo', l.memo,
             'kind', e.kind, 'source_type', e.source_type, 'source_id', e.source_id,
             'debit', l.debit::numeric(19,2)::text, 'credit', l.credit::numeric(19,2)::text) as j
      from ledger.journal_lines l
      join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
     where l.corporation_id = p_corporation_id and l.account_id = p_account_id and l.entry_date between p_from and p_to
     order by e.entry_date, e.posted_at, l.line_no
     limit 2000) x;
  return pg_catalog.jsonb_build_object('account_id', v_account.id, 'code', v_account.code, 'name', v_account.name,
    'account_type', v_account.account_type, 'opening_net', v_opening::numeric(19,2)::text, 'line_count', v_count,
    'truncated', v_count > 2000, 'lines', v_lines);
end $$;

-- An export (CSV) is recorded in the audit log before the file is produced: who, which report, which window, which format.
-- It needs export.create, which is a narrower capability than viewing a report.
create function workflow.log_report_export(p_actor_user_id uuid, p_corporation_id uuid, p_report text, p_from date, p_to date, p_format text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  v_ws := private.read_gate(p_actor_user_id, p_corporation_id, 'export.create');
  if p_report !~ '^[a-z-]{1,40}$' or p_format not in ('csv') then
    raise exception 'Unknown report or format.' using errcode = '22023';
  end if;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'report.exported', 'report', p_report, null, null,
    pg_catalog.jsonb_build_object('from', p_from, 'to', p_to, 'format', p_format));
end $$;

grant execute on function workflow.report_balances(uuid, uuid, date, date), workflow.report_general_ledger(uuid, uuid, uuid, date, date), workflow.log_report_export(uuid, uuid, text, date, date, text) to service_role;
alter function workflow.report_balances(uuid, uuid, date, date) owner to nl_workflow;
alter function workflow.report_general_ledger(uuid, uuid, uuid, date, date) owner to nl_workflow;
alter function workflow.log_report_export(uuid, uuid, text, date, date, text) owner to nl_workflow;
revoke create on schema workflow from nl_workflow;
