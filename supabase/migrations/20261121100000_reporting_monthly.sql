-- Phase 6 (third report slice of Phase 6): revenue and expenses by month, read from the ledger in one query. Read-only; the actor is
-- re-verified in SQL (private.read_gate, report.read). Closing entries and their reopen reversals are excluded, as in report_balances.
-- Months with no activity are not returned.

grant create on schema workflow to nl_workflow;

create function workflow.report_monthly_pl(p_actor_user_id uuid, p_corporation_id uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'report.read');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'Choose a period of up to five years that ends on or after its start.' using errcode = '22023';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'month', m.month::text, 'revenue', m.revenue::numeric(19,2)::text, 'expenses', m.expenses::numeric(19,2)::text) order by m.month)
      from (
        select date_trunc('month', l.entry_date)::date as month,
               sum(case when a.account_type = 'revenue' then l.credit - l.debit else 0 end) as revenue,
               sum(case when a.account_type = 'expense' then l.debit - l.credit else 0 end) as expenses
          from ledger.journal_lines l
          join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
          join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
         where l.corporation_id = p_corporation_id and l.entry_date between p_from and p_to
           and a.account_type in ('revenue', 'expense')
           and e.kind <> 'closing' and e.source_type <> 'fiscal_year_closing'
         group by 1) m
  ), '[]'::jsonb);
end $$;

grant execute on function workflow.report_monthly_pl(uuid, uuid, date, date) to service_role;
alter function workflow.report_monthly_pl(uuid, uuid, date, date) owner to nl_workflow;
revoke create on schema workflow from nl_workflow;
