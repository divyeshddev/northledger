-- Phase 5 / 4: the year-end checklist (spec 35.2). A read-only function: it counts what needs attention, it fixes nothing and
-- it never locks or closes anything. Items the product cannot know (bank reconciliation, prepaid expenses) are stated as such,
-- never shown as a number or a tick.

grant create on schema workflow to nl_workflow;

create function workflow.year_end_checklist(p_actor_user_id uuid, p_corporation_id uuid, p_fiscal_year_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fy ledger.fiscal_years; v_items jsonb := '[]'::jsonb;
  v_n integer; v_amt numeric; v_loans jsonb; v_unfiled integer; v_missing_periods integer; v_ded numeric; v_er numeric; v_open_periods integer;
  v_registered boolean; v_expected integer; v_have integer;
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'report.read');
  select * into fy from ledger.fiscal_years x where x.corporation_id = p_corporation_id and x.id = p_fiscal_year_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;

  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'bank_reconciliation', 'label', 'Bank accounts reconciled',
    'status', 'not_available', 'detail', 'Bank reconciliation is not built yet, so NorthLedger cannot tell you whether your accounts are reconciled. Reconcile them outside the app.'));

  select count(*), coalesce(sum(b.balance), 0) into v_n, v_amt from public.invoice_balances b join public.invoices i on i.corporation_id = b.corporation_id and i.id = b.invoice_id
   where b.corporation_id = p_corporation_id and b.status = 'issued' and b.balance > 0 and i.issue_date <= fy.end_date;
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'unpaid_invoices', 'label', 'Invoices unpaid at year-end reviewed',
    'status', case when v_n = 0 then 'ok' else 'attention' end, 'count', v_n, 'amount', v_amt::text,
    'detail', 'Issued invoices dated up to the year end that still have a balance today. Review them, and any write-off, with your accountant.'));

  select count(*) into v_n from public.expenses e where e.corporation_id = p_corporation_id and e.status = 'posted' and e.expense_date between fy.start_date and fy.end_date
     and not exists (select 1 from public.expense_documents d where d.corporation_id = e.corporation_id and d.expense_id = e.id);
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'missing_receipts', 'label', 'Expenses missing receipts',
    'status', case when v_n = 0 then 'ok' else 'attention' end, 'count', v_n, 'detail', 'Posted expenses in the year with no receipt attached.'));

  select count(*) into v_n from public.expenses e where e.corporation_id = p_corporation_id and e.status = 'posted' and e.review_status = 'review_required'
     and e.expense_date between fy.start_date and fy.end_date;
  select v_n + count(*) into v_n from public.invoice_write_offs w where w.corporation_id = p_corporation_id and w.review_status = 'review_required'
     and w.written_off_on between fy.start_date and fy.end_date;
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'accountant_review', 'label', 'Items flagged "accountant review required"',
    'status', case when v_n = 0 then 'ok' else 'attention' end, 'count', v_n, 'detail', 'Expenses and write-offs in the year that are flagged for review and not yet cleared.'));

  select count(*), coalesce(sum(c.cost), 0) into v_n, v_amt from public.capital_assets c where c.corporation_id = p_corporation_id and c.acquisition_date between fy.start_date and fy.end_date;
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'capital_purchases', 'label', 'Capital purchases reviewed',
    'status', case when v_n = 0 then 'ok' else 'manual' end, 'count', v_n, 'amount', v_amt::text,
    'detail', 'Capital purchases are recorded in the register. NorthLedger calculates no capital cost allowance: your accountant does.'));

  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'prepaid_expenses', 'label', 'Prepaid expenses flagged',
    'status', 'manual', 'detail', 'NorthLedger does not detect expenses that cover a period after the year end. Review them with your accountant.'));

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('shareholder_id', t.sid, 'name', t.name, 'balance_owed_to_shareholder', t.bal::text) order by t.name), '[]'::jsonb),
         count(*) filter (where t.bal < 0)
    into v_loans, v_n from (
      select s.id as sid, s.name, coalesce(sum(l.credit - l.debit), 0) as bal
        from public.shareholders s
        left join ledger.journal_lines l on l.corporation_id = s.corporation_id and l.shareholder_id = s.id and l.entry_date <= fy.end_date
          and exists (select 1 from ledger.accounts a where a.corporation_id = l.corporation_id and a.id = l.account_id and a.system_key like 'shareholder\_loan:%')
       where s.corporation_id = p_corporation_id group by s.id, s.name having count(l.id) > 0) t;
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'shareholder_loans', 'label', 'Shareholder loan balance reviewed',
    'status', case when v_n > 0 then 'attention' else 'manual' end, 'count', v_n, 'balances', v_loans,
    'detail', 'A negative balance means the shareholder owes the corporation. That can have tax consequences if not repaid in time: discuss it with your accountant. NorthLedger does not calculate them.'));

  select exists (select 1 from public.corporation_gst_registrations g where g.corporation_id = p_corporation_id and g.registered and g.effective_from <= fy.end_date
                 and coalesce(g.effective_to, date '9999-12-31') >= fy.start_date) into v_registered;
  select count(*) into v_unfiled from public.gst_hst_periods p where p.corporation_id = p_corporation_id and p.period_end between fy.start_date and fy.end_date and p.status = 'open';
  -- the periods the registration SHOULD have produced in this year (periods are created on demand, so absence is not "filed")
  select count(distinct b.period_start) into v_expected from pg_catalog.generate_series(fy.start_date, fy.end_date, interval '1 day') g,
    lateral private.gst_period_bounds(p_corporation_id, g::date) b where b.period_end between fy.start_date and fy.end_date;
  select count(*) into v_have from public.gst_hst_periods p where p.corporation_id = p_corporation_id and p.period_end between fy.start_date and fy.end_date;
  v_missing_periods := greatest(v_expected - v_have, 0);
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'gst_hst_filed', 'label', 'GST/HST periods filed',
    'status', case when not v_registered then 'ok' when v_unfiled > 0 or v_missing_periods > 0 then 'attention' else 'ok' end, 'count', v_unfiled + v_missing_periods,
    'detail', case when not v_registered then 'The corporation was not registered for GST/HST in this year.'
                   when v_missing_periods > 0 then v_missing_periods || ' reporting period(s) of this year have not been created yet. Open GST/HST and generate them: they are not counted as filed.'
                   else 'Reporting periods ending in the year that are not recorded as filed.' end));

  select coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'payroll_deductions'), 0), coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'employer_contrib_payable'), 0)
    into v_ded, v_er from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corporation_id and a.system_key in ('payroll_deductions', 'employer_contrib_payable') and l.entry_date <= fy.end_date;
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'payroll_remittances', 'label', 'Payroll remittances up to date',
    'status', case when v_ded + v_er > 0 then 'attention' else 'ok' end, 'amount', (v_ded + v_er)::text,
    'detail', 'Payroll source deductions and employer contributions recorded as owing at the year end and not yet recorded as remitted. Remittances recorded after the year end are not counted.'));

  select count(*) into v_n from public.dividend_distributions d where d.corporation_id = p_corporation_id and d.status <> 'cancelled' and d.declaration_date between fy.start_date and fy.end_date
     and d.supporting_document_id is null;
  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'dividend_resolutions', 'label', 'Dividends have resolutions attached',
    'status', case when v_n = 0 then 'ok' else 'attention' end, 'count', v_n, 'detail', 'Dividends declared in the year with no resolution document attached.'));

  v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key', 'foreign_currency', 'label', 'Open foreign-currency balances listed',
    'status', 'not_available', 'detail', 'Foreign-currency documents are not supported yet, so there is nothing to list.'));

  select count(*) into v_open_periods from ledger.fiscal_periods fp where fp.corporation_id = p_corporation_id and fp.fiscal_year_id = p_fiscal_year_id and fp.status = 'open';
  return pg_catalog.jsonb_build_object('fiscal_year_id', fy.id, 'start_date', fy.start_date, 'end_date', fy.end_date, 'status', fy.status,
    'open_periods', v_open_periods, 'items', v_items);
end $$;

grant execute on function workflow.year_end_checklist(uuid, uuid, uuid) to service_role;
alter function workflow.year_end_checklist(uuid, uuid, uuid) owner to nl_workflow;
revoke create on schema workflow from nl_workflow;

-- ── fiscal periods for the lock screen (the ledger schema is not exposed; the ledger policies still decide who reads) ──────
create view public.fiscal_period_list with (security_invoker = true) as
  select fp.corporation_id, fp.id, fp.fiscal_year_id, fy.start_date as year_start, fy.end_date as year_end, fy.status as year_status,
         fp.period_start, fp.period_end, fp.status, fp.lock_source, fp.locked_at, fp.lock_reason,
         (select count(*) from ledger.period_lock_events e where e.corporation_id = fp.corporation_id and e.fiscal_period_id = fp.id)::int as lock_events
    from ledger.fiscal_periods fp join ledger.fiscal_years fy on fy.corporation_id = fp.corporation_id and fy.id = fp.fiscal_year_id;
grant select on public.fiscal_period_list to authenticated;
create view public.period_lock_history with (security_invoker = true) as
  select e.corporation_id, e.id, e.fiscal_period_id, fp.period_start, fp.period_end, e.action, e.source, e.reason, e.actor_user_id, e.occurred_at
    from ledger.period_lock_events e join ledger.fiscal_periods fp on fp.corporation_id = e.corporation_id and fp.id = e.fiscal_period_id;
grant select on public.period_lock_history to authenticated;
