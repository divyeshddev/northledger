-- Phase 4 / 4: invoice, credit note and payment workflows with their control-total verifiers.
-- Posting lines are built HERE, from the stored rows, in one place (D-85); the amounts on those rows (line totals, tax
-- allocation) come from packages/domain and are re-checked here by private.assert_document_totals (a control total, not a
-- second calculation of the allocation). Pattern: ledger migration 3 header (gate first, one transaction, post_entry, audit).

grant create on schema private, workflow, ledger to nl_workflow;

-- ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create function private.ledger_tax_code(p_tax_code text, p_province text, p_rate numeric) returns text
language sql immutable set search_path = '' as $$
  select case when p_tax_code = 'gst_hst' then 'gst_hst:' || p_province || ':' || pg_catalog.trim_scale(p_rate)::text else p_tax_code end
$$;

-- Internal consistency of a document's stored numbers (control totals) and its tax against the rate on file and the
-- registration in force at its date.
create function private.assert_document_totals(p_corporation uuid, p_kind text, p_id uuid) returns void
language plpgsql set search_path = '' as $$
declare v_head jsonb; v_lines jsonb; v_date date; v_prov text; v_rate numeric; r record;
begin
  if p_kind = 'invoice' then
    select pg_catalog.jsonb_build_object('subtotal', i.subtotal, 'tax_total', i.tax_total, 'total', i.total, 'date', i.issue_date,
           'prov', i.place_of_supply_province) into v_head
      from public.invoices i where i.corporation_id = p_corporation and i.id = p_id;
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l)), '[]'::jsonb) into v_lines
      from public.invoice_lines l where l.corporation_id = p_corporation and l.invoice_id = p_id;
  else
    select pg_catalog.jsonb_build_object('subtotal', c.subtotal, 'tax_total', c.tax_total, 'total', c.total, 'date', i.issue_date,
           'prov', i.place_of_supply_province) into v_head
      from public.credit_notes c join public.invoices i on i.corporation_id = c.corporation_id and i.id = c.invoice_id
     where c.corporation_id = p_corporation and c.id = p_id;
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l)), '[]'::jsonb) into v_lines
      from public.credit_note_lines l where l.corporation_id = p_corporation and l.credit_note_id = p_id;
  end if;
  if v_head is null then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  v_date := (v_head ->> 'date')::date;
  v_prov := v_head ->> 'prov';
  if exists (select 1 from pg_catalog.jsonb_to_recordset(v_lines) x (quantity numeric, unit_price numeric, line_total numeric)
              where x.line_total <> pg_catalog.round(x.quantity * x.unit_price, 2)) then
    raise exception 'A line total does not equal quantity times price, rounded to the cent.' using errcode = '22023';
  end if;
  if (select coalesce(sum(x.line_total), 0) from pg_catalog.jsonb_to_recordset(v_lines) x (line_total numeric)) <> (v_head ->> 'subtotal')::numeric then
    raise exception 'The subtotal does not equal the sum of the lines.' using errcode = '22023';
  end if;
  if (select coalesce(sum(x.tax_amount), 0) from pg_catalog.jsonb_to_recordset(v_lines) x (tax_amount numeric)) <> (v_head ->> 'tax_total')::numeric then
    raise exception 'The tax total does not equal the sum of the line taxes.' using errcode = '22023';
  end if;
  for r in select x.tax_code, x.tax_rate, sum(x.line_total) as base, sum(x.tax_amount) as tax
             from pg_catalog.jsonb_to_recordset(v_lines) x (tax_code text, tax_rate numeric, line_total numeric, tax_amount numeric)
            group by x.tax_code, x.tax_rate
  loop
    if r.tax <> pg_catalog.round(r.base * r.tax_rate / 100, 2) then
      raise exception 'The tax on the % lines does not equal the rate applied to their total.', r.tax_code using errcode = '22023';
    end if;
    if r.tax_code = 'gst_hst' then
      if v_prov is null then
        raise exception 'Choose the place of supply (province) before charging GST/HST.' using errcode = '22023';
      end if;
      select g.rate into v_rate from ref.gst_hst_rates g
       where g.jurisdiction = v_prov and v_date between g.effective_from and coalesce(g.effective_to, date '9999-12-31');
      if v_rate is null then
        raise exception 'No GST/HST rate is on file for % on %. Enter the document without tax and ask your accountant.', v_prov, v_date
          using errcode = '22023';
      end if;
      if v_rate <> r.tax_rate then
        raise exception 'The rate % does not match the rate on file (%) for % on %.', r.tax_rate, v_rate, v_prov, v_date using errcode = '22023';
      end if;
    end if;
  end loop;
  if (v_head ->> 'tax_total')::numeric > 0 and not exists (
       select 1 from public.corporation_gst_registrations g where g.corporation_id = p_corporation and g.registered
          and v_date between g.effective_from and coalesce(g.effective_to, date '9999-12-31')) then
    raise exception 'The corporation is not registered for GST/HST on %, so it cannot charge it.', v_date using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.jsonb_to_recordset(v_lines) x (tax_code text) where x.tax_code = 'none')
     and exists (select 1 from public.corporation_gst_registrations g where g.corporation_id = p_corporation and g.registered
          and v_date between g.effective_from and coalesce(g.effective_to, date '9999-12-31')) then
    raise exception 'The corporation is registered for GST/HST on %: choose GST/HST, zero-rated or exempt for every line.', v_date
      using errcode = '22023';
  end if;
end $$;

create function private.invoice_balance(p_corporation uuid, p_invoice uuid) returns numeric
language sql set search_path = '' as $$
  select i.total - coalesce((select sum(a.amount) from public.payment_allocations a where a.corporation_id = i.corporation_id and a.invoice_id = i.id), 0)
                 - coalesce((select sum(a.amount) from public.credit_note_applications a where a.corporation_id = i.corporation_id and a.invoice_id = i.id), 0)
  from public.invoices i where i.corporation_id = p_corporation and i.id = p_invoice
$$;

-- gapless: the counter row is locked, so a number exists only if the document that took it commits
create function private.allocate_number(p_corporation uuid, p_workspace uuid, p_kind text, p_date date) returns text
language plpgsql set search_path = '' as $$
declare s public.number_sequences;
begin
  insert into public.number_sequences (workspace_id, corporation_id, kind, prefix) values
    (p_workspace, p_corporation, p_kind, case p_kind when 'invoice' then 'INV-' else 'CN-' end) on conflict do nothing;
  select * into s from public.number_sequences n where n.corporation_id = p_corporation and n.kind = p_kind for update;
  update public.number_sequences set next_value = s.next_value + 1, updated_at = now() where corporation_id = p_corporation and kind = p_kind;
  return private.format_document_number(s.prefix, s.padding, s.include_year, extract(year from p_date)::integer, s.next_value);
end $$;

-- ── verifiers ────────────────────────────────────────────────────────────────────────────────────────────────────────
create function ledger.verify_invoice(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_inv public.invoices; v_ar numeric; v_rev numeric; v_tax numeric; v_other integer;
begin
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation and i.id = p_source_id;
  if not found then raise exception 'source invoice not found in this corporation' using errcode = '22023'; end if;
  if p_event = 'issue' then
    if p_kind <> 'standard' or p_entry_date is distinct from v_inv.issue_date then
      raise exception 'the entry date must equal the invoice issue date' using errcode = '22023';
    end if;
    perform private.assert_document_totals(p_corporation, 'invoice', p_source_id);
    select coalesce(sum(x.debit) filter (where a.system_key = 'ar'), 0),
           coalesce(sum(x.credit) filter (where a.account_type = 'revenue'), 0),
           coalesce(sum(x.credit) filter (where a.system_key = 'gst_collected'), 0),
           count(*) filter (where not (coalesce(a.system_key, '') in ('ar', 'gst_collected') or a.account_type = 'revenue'))
      into v_ar, v_rev, v_tax, v_other
      from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
      join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
    if v_ar <> v_inv.total or v_rev <> v_inv.subtotal or v_tax <> v_inv.tax_total or v_other <> 0 then
      raise exception 'control total: receivable %, revenue %, GST/HST % do not match the invoice', v_ar, v_rev, v_tax using errcode = 'NL013';
    end if;
  elsif p_event = 'void' then
    if p_kind <> 'reversal' then raise exception 'a void is a reversal' using errcode = '22023'; end if;
  else
    raise exception 'unknown invoice event %', p_event using errcode = '22023';
  end if;
end $$;

create function ledger.verify_credit_note(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_cn public.credit_notes; v_rev numeric; v_tax numeric; v_ar numeric; v_cc numeric; v_other integer; v_applied numeric;
begin
  select * into v_cn from public.credit_notes c where c.corporation_id = p_corporation and c.id = p_source_id;
  if not found then raise exception 'source credit note not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'issue' or p_kind <> 'standard' or p_entry_date is distinct from v_cn.issue_date then
    raise exception 'the entry date must equal the credit note issue date' using errcode = '22023';
  end if;
  perform private.assert_document_totals(p_corporation, 'credit_note', p_source_id);
  select coalesce(sum(a.amount), 0) into v_applied from public.credit_note_applications a
   where a.corporation_id = p_corporation and a.credit_note_id = p_source_id and a.at_issue;
  select coalesce(sum(x.debit) filter (where a.account_type = 'revenue'), 0),
         coalesce(sum(x.debit) filter (where a.system_key = 'gst_collected'), 0),
         coalesce(sum(x.credit) filter (where a.system_key = 'ar'), 0),
         coalesce(sum(x.credit) filter (where a.system_key = 'customer_credits'), 0),
         count(*) filter (where not (coalesce(a.system_key, '') in ('ar', 'gst_collected', 'customer_credits') or a.account_type = 'revenue'))
    into v_rev, v_tax, v_ar, v_cc, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_rev <> v_cn.subtotal or v_tax <> v_cn.tax_total or v_ar <> v_applied or v_cc <> v_cn.total - v_applied or v_other <> 0 then
    raise exception 'control total: the credit note entry does not match the document' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_payment(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_p public.payments; v_bank uuid; v_alloc numeric; v_dr_bank numeric; v_cr_ar numeric; v_cr_un numeric; v_other integer;
begin
  select * into v_p from public.payments p where p.corporation_id = p_corporation and p.id = p_source_id;
  if not found then raise exception 'source payment not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'receive' or p_kind <> 'standard' or p_entry_date is distinct from v_p.payment_date then
    raise exception 'the entry date must equal the payment date' using errcode = '22023';
  end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = v_p.bank_account_id;
  select coalesce(sum(a.amount), 0) into v_alloc from public.payment_allocations a
   where a.corporation_id = p_corporation and a.payment_id = p_source_id and a.at_receipt;
  select coalesce(sum(x.debit) filter (where x.account_id = v_bank), 0),
         coalesce(sum(x.credit) filter (where a.system_key = 'ar'), 0),
         coalesce(sum(x.credit) filter (where a.system_key = 'unapplied_receipts'), 0),
         count(*) filter (where not (x.account_id = v_bank or coalesce(a.system_key, '') in ('ar', 'unapplied_receipts')))
    into v_dr_bank, v_cr_ar, v_cr_un, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr_bank <> v_p.amount or v_cr_ar <> v_alloc or v_cr_un <> v_p.amount - v_alloc or v_other <> 0 then
    raise exception 'control total: the payment entry does not match the payment and its allocations' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_payment_allocation(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_a public.payment_allocations; v_dr numeric; v_cr numeric; v_other integer;
begin
  select * into v_a from public.payment_allocations a where a.corporation_id = p_corporation and a.id = p_source_id and not a.at_receipt;
  if not found then raise exception 'source allocation not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'allocate' or p_kind <> 'standard' or p_entry_date is distinct from v_a.allocated_on then
    raise exception 'the entry date must equal the allocation date' using errcode = '22023';
  end if;
  select coalesce(sum(x.debit) filter (where a.system_key = 'unapplied_receipts'), 0), coalesce(sum(x.credit) filter (where a.system_key = 'ar'), 0),
         count(*) filter (where coalesce(a.system_key, '') not in ('unapplied_receipts', 'ar'))
    into v_dr, v_cr, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> v_a.amount or v_cr <> v_a.amount or v_other <> 0 then
    raise exception 'control total: the allocation entry does not match' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_credit_application(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_a public.credit_note_applications; v_dr numeric; v_cr numeric; v_other integer;
begin
  select * into v_a from public.credit_note_applications a where a.corporation_id = p_corporation and a.id = p_source_id and not a.at_issue;
  if not found then raise exception 'source application not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'apply' or p_kind <> 'standard' or p_entry_date is distinct from v_a.applied_on then
    raise exception 'the entry date must equal the application date' using errcode = '22023';
  end if;
  select coalesce(sum(x.debit) filter (where a.system_key = 'customer_credits'), 0), coalesce(sum(x.credit) filter (where a.system_key = 'ar'), 0),
         count(*) filter (where coalesce(a.system_key, '') not in ('customer_credits', 'ar'))
    into v_dr, v_cr, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> v_a.amount or v_cr <> v_a.amount or v_other <> 0 then
    raise exception 'control total: the credit application entry does not match' using errcode = 'NL013';
  end if;
end $$;

insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('invoice', 'Invoice issue (R1) and void (R2)', 'ledger.verify_invoice(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard', 'reversal'], true),
  ('credit_note', 'Credit note issue (R4)', 'ledger.verify_credit_note(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('payment', 'Payment received (R3)', 'ledger.verify_payment(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('payment_allocation', 'Later allocation of an unapplied receipt (R3)', 'ledger.verify_payment_allocation(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('credit_note_application', 'Later application of an unapplied credit (R4)', 'ledger.verify_credit_application(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true);

-- ── invoice drafts ───────────────────────────────────────────────────────────────────────────────────────────────────
-- p_payload keys: client_id, contract_id, issue_date, due_date, service_period_start, service_period_end, payment_terms_days,
-- place_of_supply_province, notes, subtotal, tax_total, total, client_request_id, expected_row_version,
-- recurring_source_contract_id, recurring_period_key, lines[{description, quantity, unit_price, line_total, tax_code, tax_rate,
-- tax_amount, revenue_account_id?, time_entry_ids?[]}]. Amounts are exact decimals computed by packages/domain.
create function workflow.save_invoice_draft(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid := p_invoice_id; v_inv public.invoices; v_key text; v_line jsonb; v_n integer := 0;
  v_line_id uuid; v_acct uuid; v_te uuid; v_te_row public.time_entries; v_client uuid; v_contract uuid;
  v_allowed text[] := array['client_id','contract_id','issue_date','due_date','service_period_start','service_period_end',
    'payment_terms_days','place_of_supply_province','notes','subtotal','tax_total','total','client_request_id','expected_row_version',
    'recurring_source_contract_id','recurring_period_key','lines'];
  v_line_allowed text[] := array['description','quantity','unit_price','line_total','tax_code','tax_rate','tax_amount','revenue_account_id','time_entry_ids'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  if pg_catalog.jsonb_typeof(p_payload -> 'lines') is distinct from 'array' then
    raise exception 'An invoice needs a list of lines.' using errcode = '22023';
  end if;
  v_client := (p_payload ->> 'client_id')::uuid;
  v_contract := nullif(p_payload ->> 'contract_id', '')::uuid;
  if v_contract is not null and not exists (select 1 from public.contracts c where c.corporation_id = p_corporation_id and c.id = v_contract and c.client_id = v_client) then
    raise exception 'That contract does not belong to this client.' using errcode = '22023';
  end if;

  if v_id is null then
    if p_payload ->> 'client_request_id' is not null then
      select i.id into v_id from public.invoices i where i.corporation_id = p_corporation_id and i.client_request_id = (p_payload ->> 'client_request_id')::uuid;
      if found then return v_id; end if;
    end if;
    begin
      insert into public.invoices (workspace_id, corporation_id, client_id, contract_id, issue_date, due_date, service_period_start,
        service_period_end, payment_terms_days, place_of_supply_province, notes, subtotal, tax_total, total, client_request_id,
        recurring_source_contract_id, recurring_period_key)
      values (v_ws, p_corporation_id, v_client, v_contract, (p_payload ->> 'issue_date')::date, (p_payload ->> 'due_date')::date,
        nullif(p_payload ->> 'service_period_start', '')::date, nullif(p_payload ->> 'service_period_end', '')::date,
        coalesce((p_payload ->> 'payment_terms_days')::smallint, 30), nullif(p_payload ->> 'place_of_supply_province', ''),
        p_payload ->> 'notes', (p_payload ->> 'subtotal')::numeric, (p_payload ->> 'tax_total')::numeric, (p_payload ->> 'total')::numeric,
        nullif(p_payload ->> 'client_request_id', '')::uuid, nullif(p_payload ->> 'recurring_source_contract_id', '')::uuid,
        nullif(p_payload ->> 'recurring_period_key', ''))
      returning id into v_id;
    exception when unique_violation then
      select i.id into v_id from public.invoices i where i.corporation_id = p_corporation_id
        and ((i.client_request_id is not null and i.client_request_id = nullif(p_payload ->> 'client_request_id', '')::uuid)
          or (i.recurring_period_key = nullif(p_payload ->> 'recurring_period_key', '')
              and i.recurring_source_contract_id = nullif(p_payload ->> 'recurring_source_contract_id', '')::uuid));
      if v_id is null then raise; end if;
      return v_id;
    end;
  else
    select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = v_id for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_inv.status <> 'draft' then raise exception 'Only a draft invoice can be edited.' using errcode = '42501'; end if;
    if p_payload ->> 'expected_row_version' is not null and (p_payload ->> 'expected_row_version')::bigint <> v_inv.row_version then
      raise exception 'This invoice was changed by someone else. Reload it and try again.' using errcode = '40001';
    end if;
    update public.invoices set client_id = v_client, contract_id = v_contract, issue_date = (p_payload ->> 'issue_date')::date,
      due_date = (p_payload ->> 'due_date')::date, service_period_start = nullif(p_payload ->> 'service_period_start', '')::date,
      service_period_end = nullif(p_payload ->> 'service_period_end', '')::date,
      payment_terms_days = coalesce((p_payload ->> 'payment_terms_days')::smallint, 30),
      place_of_supply_province = nullif(p_payload ->> 'place_of_supply_province', ''), notes = p_payload ->> 'notes',
      subtotal = (p_payload ->> 'subtotal')::numeric, tax_total = (p_payload ->> 'tax_total')::numeric, total = (p_payload ->> 'total')::numeric
     where corporation_id = p_corporation_id and id = v_id;
  end if;

  -- release the time this draft held, then take what the new lines name (entries held elsewhere stay 'invoiced' and fail)
  update public.time_entries t set status = 'unbilled'
   where t.corporation_id = p_corporation_id
     and t.id in (select l.time_entry_id from public.invoice_time_entries l where l.corporation_id = p_corporation_id and l.invoice_id = v_id);
  delete from public.invoice_time_entries where corporation_id = p_corporation_id and invoice_id = v_id;
  delete from public.invoice_lines where corporation_id = p_corporation_id and invoice_id = v_id;

  for v_line in select e from pg_catalog.jsonb_array_elements(p_payload -> 'lines') e loop
    v_n := v_n + 1;
    for v_key in select k from pg_catalog.jsonb_object_keys(v_line) k loop
      if not (v_key = any (v_line_allowed)) then raise exception 'Unknown line field "%".', v_key using errcode = '22023'; end if;
    end loop;
    v_acct := nullif(v_line ->> 'revenue_account_id', '')::uuid;
    if v_acct is null then
      select a.id into v_acct from ledger.accounts a where a.corporation_id = p_corporation_id and a.system_key = 'revenue_services';
    end if;
    if not exists (select 1 from ledger.accounts a where a.corporation_id = p_corporation_id and a.id = v_acct and a.account_type = 'revenue' and a.is_active
                    and (coalesce(a.system_key, '') in ('revenue_services', 'other_income') or not a.is_system)) then
      raise exception 'Line % needs an active revenue account.', v_n using errcode = '22023';
    end if;
    insert into public.invoice_lines (workspace_id, corporation_id, invoice_id, line_no, description, quantity, unit_price, line_total,
      tax_code, tax_rate, tax_amount, revenue_account_id)
    values (v_ws, p_corporation_id, v_id, v_n, v_line ->> 'description', (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'line_total')::numeric, v_line ->> 'tax_code', coalesce((v_line ->> 'tax_rate')::numeric, 0),
      coalesce((v_line ->> 'tax_amount')::numeric, 0), v_acct) returning id into v_line_id;
    if pg_catalog.jsonb_typeof(v_line -> 'time_entry_ids') = 'array' then
      for v_te in select (e #>> '{}')::uuid from pg_catalog.jsonb_array_elements(v_line -> 'time_entry_ids') e order by 1 loop
        select * into v_te_row from public.time_entries t where t.corporation_id = p_corporation_id and t.id = v_te for update;
        if not found or v_te_row.status <> 'unbilled' then
          raise exception 'A time entry on this invoice is no longer unbilled.' using errcode = '22023';
        end if;
        if not exists (select 1 from public.contracts c where c.corporation_id = p_corporation_id and c.id = v_te_row.contract_id and c.client_id = v_client) then
          raise exception 'A time entry belongs to a different client.' using errcode = '22023';
        end if;
        update public.time_entries set status = 'invoiced' where corporation_id = p_corporation_id and id = v_te;
        insert into public.invoice_time_entries (workspace_id, corporation_id, time_entry_id, invoice_id, invoice_line_id)
        values (v_ws, p_corporation_id, v_te, v_id, v_line_id);
      end loop;
    end if;
  end loop;
  perform private.assert_document_totals(p_corporation_id, 'invoice', v_id);
  return v_id;
end $$;

create function workflow.delete_invoice_draft(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_inv public.invoices;
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write');
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_inv.status <> 'draft' then raise exception 'Only a draft can be deleted. Void an issued invoice instead.' using errcode = '42501'; end if;
  update public.time_entries t set status = 'unbilled'
   where t.corporation_id = p_corporation_id
     and t.id in (select l.time_entry_id from public.invoice_time_entries l where l.corporation_id = p_corporation_id and l.invoice_id = p_invoice_id);
  delete from public.invoice_time_entries where corporation_id = p_corporation_id and invoice_id = p_invoice_id;
  delete from public.invoice_lines where corporation_id = p_corporation_id and invoice_id = p_invoice_id;
  delete from public.invoices where corporation_id = p_corporation_id and id = p_invoice_id;
end $$;

-- ── issue (R1) ───────────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.issue_invoice(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid, p_expected_row_version bigint default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_inv public.invoices; v_corp public.corporations; v_cl public.clients; v_number text; v_lines jsonb; v_entry uuid; v_reg public.corporation_gst_registrations;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_inv.status = 'issued' then return v_inv.issue_entry_id; end if;   -- idempotent replay
  if v_inv.status <> 'draft' then raise exception 'This invoice is void.' using errcode = '42501'; end if;
  if p_expected_row_version is not null and p_expected_row_version <> v_inv.row_version then
    raise exception 'This invoice was changed by someone else. Reload it and try again.' using errcode = '40001';
  end if;
  if v_inv.total <= 0 then raise exception 'An invoice needs at least one line with an amount before it can be issued.' using errcode = '22023'; end if;
  perform private.assert_document_totals(p_corporation_id, 'invoice', p_invoice_id);
  select * into v_corp from public.corporations c where c.id = p_corporation_id;
  select * into v_cl from public.clients c where c.corporation_id = p_corporation_id and c.id = v_inv.client_id;
  select * into v_reg from public.corporation_gst_registrations g where g.corporation_id = p_corporation_id and g.registered
     and v_inv.issue_date between g.effective_from and coalesce(g.effective_to, date '9999-12-31');
  v_number := private.allocate_number(p_corporation_id, v_ws, 'invoice', v_inv.issue_date);

  select pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'ar', 'debit', v_inv.total)) ||
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('account_id', g.acct, 'credit', g.amt, 'tax_code', g.code) order by g.acct, g.code)
                     from (select l.revenue_account_id as acct, private.ledger_tax_code(l.tax_code, v_inv.place_of_supply_province, l.tax_rate) as code, sum(l.line_total) as amt
                             from public.invoice_lines l where l.corporation_id = p_corporation_id and l.invoice_id = p_invoice_id
                            group by 1, 2 having sum(l.line_total) > 0) g), '[]'::jsonb) ||
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('system_key', 'gst_collected', 'credit', g.amt, 'tax_code', g.code) order by g.code)
                     from (select private.ledger_tax_code(l.tax_code, v_inv.place_of_supply_province, l.tax_rate) as code, sum(l.tax_amount) as amt
                             from public.invoice_lines l where l.corporation_id = p_corporation_id and l.invoice_id = p_invoice_id
                            group by 1 having sum(l.tax_amount) > 0) g), '[]'::jsonb)
    into v_lines;

  v_entry := ledger.post_entry(p_corporation_id, v_inv.issue_date, 'standard', 'invoice', p_invoice_id, 'issue',
    p_corporation_id::text || ':invoice:' || p_invoice_id::text || ':issue', v_lines, 'Invoice ' || v_number, 'R1', 1);

  update public.invoices set status = 'issued', invoice_number = v_number, issued_at = pg_catalog.now(), issued_by = p_actor_user_id,
    issue_entry_id = v_entry,
    issued_snapshot = pg_catalog.jsonb_build_object(
      'corporation', pg_catalog.jsonb_build_object('legal_name', v_corp.legal_name, 'operating_name', v_corp.operating_name,
        'business_number', v_corp.business_number, 'gst_hst_number', v_reg.gst_hst_number, 'address_line1', v_corp.address_line1,
        'address_line2', v_corp.address_line2, 'city', v_corp.city, 'postal_code', v_corp.postal_code, 'province', v_corp.province),
      'client', pg_catalog.jsonb_build_object('name', v_cl.name, 'company_name', v_cl.company_name, 'email', v_cl.email,
        'address_line1', v_cl.billing_address_line1, 'address_line2', v_cl.billing_address_line2, 'city', v_cl.billing_city,
        'region', v_cl.billing_region, 'postal_code', v_cl.billing_postal_code, 'country', v_cl.billing_country,
        'tax_identifier', v_cl.tax_identifier))
   where corporation_id = p_corporation_id and id = p_invoice_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'invoice.issued', 'invoice', p_invoice_id::text, null,
    pg_catalog.jsonb_build_object('number', v_number, 'total', v_inv.total, 'entry_id', v_entry));
  return v_entry;
end $$;

create function workflow.mark_invoice_sent(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_inv public.invoices;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_inv.status <> 'issued' then raise exception 'Only an issued invoice can be marked as sent.' using errcode = '22023'; end if;
  if v_inv.sent_at is null then
    update public.invoices set sent_at = pg_catalog.now() where corporation_id = p_corporation_id and id = p_invoice_id;
    perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'invoice.sent', 'invoice', p_invoice_id::text);
  end if;
end $$;

-- ── void (R2) ────────────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.void_invoice(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid, p_void_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_inv public.invoices; v_entry uuid; v_lp record;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_inv.status = 'void' then return v_inv.void_entry_id; end if;
  if v_inv.status <> 'issued' then raise exception 'Only an issued invoice can be voided.' using errcode = '22023'; end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'Give a reason of at least 5 characters.' using errcode = '22023'; end if;
  if p_void_date < v_inv.issue_date then raise exception 'The void date cannot be before the invoice date.' using errcode = '22023'; end if;
  if exists (select 1 from public.payment_allocations a where a.corporation_id = p_corporation_id and a.invoice_id = p_invoice_id)
     or exists (select 1 from public.credit_notes c where c.corporation_id = p_corporation_id and c.invoice_id = p_invoice_id and c.status = 'issued') then
    raise exception 'This invoice has payments or credit notes. Issue a credit note instead of voiding it.' using errcode = '22023';
  end if;
  -- the invoice's own period must be open (ACCOUNTING-MODEL R2): a locked-period invoice is corrected by a credit note
  select lp.problem into v_lp from ledger.lock_period_for_posting(p_corporation_id, v_inv.issue_date) lp;
  if v_lp.problem <> 'none' then perform ledger.raise_period_problem(v_lp.problem, v_inv.issue_date); end if;
  v_entry := ledger.post_entry(p_corporation_id, p_void_date, 'reversal', 'invoice', p_invoice_id, 'void',
    p_corporation_id::text || ':invoice:' || p_invoice_id::text || ':void', ledger.reversal_lines(p_corporation_id, v_inv.issue_entry_id),
    'Void invoice ' || v_inv.invoice_number, 'R2', 1, v_inv.issue_entry_id);
  update public.time_entries t set status = 'unbilled'
   where t.corporation_id = p_corporation_id
     and t.id in (select l.time_entry_id from public.invoice_time_entries l where l.corporation_id = p_corporation_id and l.invoice_id = p_invoice_id);
  delete from public.invoice_time_entries where corporation_id = p_corporation_id and invoice_id = p_invoice_id;
  update public.invoices set status = 'void', voided_at = pg_catalog.now(), void_reason = btrim(p_reason), void_entry_id = v_entry
   where corporation_id = p_corporation_id and id = p_invoice_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'invoice.voided', 'invoice', p_invoice_id::text, null,
    pg_catalog.jsonb_build_object('reason', btrim(p_reason), 'entry_id', v_entry));
  return v_entry;
end $$;

-- ── payments (R3) ────────────────────────────────────────────────────────────────────────────────────────────────────
-- allocations at receipt: [{invoice_id, amount}]. The unallocated remainder is an unapplied receipt (never forced onto an invoice).
create function workflow.record_payment(p_actor_user_id uuid, p_corporation_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid; v_amount numeric; v_alloc numeric := 0; v_client uuid; v_bank uuid; v_bank_acct uuid; v_type text; v_req uuid;
  v_date date; a record; v_inv public.invoices; v_lines jsonb; v_entry uuid; v_key text;
  v_allowed text[] := array['client_id','bank_account_id','payment_date','amount','method','reference','notes','client_request_id','allocations'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  v_req := (p_payload ->> 'client_request_id')::uuid;
  select p.id into v_id from public.payments p where p.corporation_id = p_corporation_id and p.client_request_id = v_req;
  if found then return v_id; end if;
  v_amount := (p_payload ->> 'amount')::numeric; v_client := (p_payload ->> 'client_id')::uuid;
  v_bank := (p_payload ->> 'bank_account_id')::uuid; v_date := (p_payload ->> 'payment_date')::date;
  if v_amount is null or v_amount <= 0 or v_amount <> pg_catalog.round(v_amount, 2) then
    raise exception 'Enter a payment amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  select b.account_type into v_type from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = v_bank and b.status = 'active';
  if not found then raise exception 'Choose an active bank account that the money was received into.' using errcode = '22023'; end if;
  if v_type in ('credit_card', 'line_of_credit') then
    raise exception 'A payment from a client cannot be received into a credit card or line of credit.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.clients c where c.corporation_id = p_corporation_id and c.id = v_client) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  v_bank_acct := private.ensure_record_account(p_corporation_id, 'bank', v_bank);
  begin
    insert into public.payments (workspace_id, corporation_id, client_id, bank_account_id, payment_date, amount, method, reference, notes, client_request_id)
    values (v_ws, p_corporation_id, v_client, v_bank, v_date, v_amount, p_payload ->> 'method', p_payload ->> 'reference', p_payload ->> 'notes', v_req)
    returning id into v_id;
  exception when unique_violation then
    select p.id into v_id from public.payments p where p.corporation_id = p_corporation_id and p.client_request_id = v_req;
    return v_id;
  end;
  -- lock the invoices in id order so concurrent allocations to one invoice serialise, then check each balance
  for a in select (e ->> 'invoice_id')::uuid as invoice_id, (e ->> 'amount')::numeric as amount
             from pg_catalog.jsonb_array_elements(coalesce(p_payload -> 'allocations', '[]'::jsonb)) e order by 1 loop
    if a.amount is null or a.amount <= 0 or a.amount <> pg_catalog.round(a.amount, 2) then
      raise exception 'Each allocation must be greater than zero, to the cent.' using errcode = '22023';
    end if;
    select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = a.invoice_id for update;
    if not found or v_inv.status <> 'issued' or v_inv.client_id <> v_client then
      raise exception 'An allocation names an invoice that is not an issued invoice of this client.' using errcode = '22023';
    end if;
    if a.amount > private.invoice_balance(p_corporation_id, a.invoice_id) then
      raise exception 'An allocation is larger than the balance of invoice %.', v_inv.invoice_number using errcode = '22023';
    end if;
    v_alloc := v_alloc + a.amount;
    insert into public.payment_allocations (workspace_id, corporation_id, payment_id, invoice_id, amount, allocated_on, at_receipt, client_request_id)
    values (v_ws, p_corporation_id, v_id, a.invoice_id, a.amount, v_date, true, pg_catalog.gen_random_uuid());
  end loop;
  if v_alloc > v_amount then raise exception 'The allocations add up to more than the payment.' using errcode = '22023'; end if;
  v_lines := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_bank_acct, 'debit', v_amount));
  if v_alloc > 0 then v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'ar', 'credit', v_alloc)); end if;
  if v_amount > v_alloc then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'unapplied_receipts', 'credit', v_amount - v_alloc));
  end if;
  v_entry := ledger.post_entry(p_corporation_id, v_date, 'standard', 'payment', v_id, 'receive',
    p_corporation_id::text || ':payment:' || v_id::text || ':receive', v_lines, 'Payment received', 'R3', 1);
  update public.payments set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  update public.payment_allocations set entry_id = v_entry where corporation_id = p_corporation_id and payment_id = v_id and at_receipt;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payment.recorded', 'payment', v_id::text, null,
    pg_catalog.jsonb_build_object('amount', v_amount, 'allocated', v_alloc, 'entry_id', v_entry));
  return v_id;
end $$;

create function workflow.allocate_payment(p_actor_user_id uuid, p_corporation_id uuid, p_payment_id uuid, p_invoice_id uuid, p_amount numeric,
  p_allocated_on date, p_client_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_p public.payments; v_inv public.invoices; v_id uuid; v_unapplied numeric; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
  select a.id into v_id from public.payment_allocations a where a.corporation_id = p_corporation_id and a.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'Enter an amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  select * into v_p from public.payments p where p.corporation_id = p_corporation_id and p.id = p_payment_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found or v_inv.status <> 'issued' or v_inv.client_id <> v_p.client_id then
    raise exception 'Choose an issued invoice of the same client.' using errcode = '22023';
  end if;
  select u.unapplied into v_unapplied from public.payment_unapplied u where u.corporation_id = p_corporation_id and u.payment_id = p_payment_id;
  if p_amount > v_unapplied then raise exception 'Only % of this payment is unapplied.', v_unapplied using errcode = '22023'; end if;
  if p_amount > private.invoice_balance(p_corporation_id, p_invoice_id) then
    raise exception 'That is more than the balance of the invoice.' using errcode = '22023';
  end if;
  insert into public.payment_allocations (workspace_id, corporation_id, payment_id, invoice_id, amount, allocated_on, at_receipt, client_request_id)
  values (v_ws, p_corporation_id, p_payment_id, p_invoice_id, p_amount, p_allocated_on, false, p_client_request_id) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, p_allocated_on, 'standard', 'payment_allocation', v_id, 'allocate',
    p_corporation_id::text || ':payment_allocation:' || v_id::text || ':allocate',
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'unapplied_receipts', 'debit', p_amount),
                                 pg_catalog.jsonb_build_object('system_key', 'ar', 'credit', p_amount)), 'Apply unapplied receipt', 'R3', 1);
  update public.payment_allocations set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payment.allocated', 'payment', p_payment_id::text, null,
    pg_catalog.jsonb_build_object('invoice_id', p_invoice_id, 'amount', p_amount));
  return v_id;
end $$;

-- ── credit notes (R4) ────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.save_credit_note_draft(p_actor_user_id uuid, p_corporation_id uuid, p_credit_note_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid := p_credit_note_id; v_cn public.credit_notes; v_inv public.invoices; v_key text; v_line jsonb; v_n integer := 0; v_acct uuid;
  v_allowed text[] := array['invoice_id','issue_date','reason','subtotal','tax_total','total','client_request_id','expected_row_version','lines'];
  v_line_allowed text[] := array['description','quantity','unit_price','line_total','tax_code','tax_rate','tax_amount','revenue_account_id'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = (p_payload ->> 'invoice_id')::uuid;
  if not found or v_inv.status <> 'issued' then
    raise exception 'A credit note refers to an issued invoice.' using errcode = '22023';
  end if;
  if (p_payload ->> 'issue_date')::date < v_inv.issue_date then
    raise exception 'A credit note cannot be dated before its invoice.' using errcode = '22023';
  end if;
  if v_id is null then
    select c.id into v_id from public.credit_notes c where c.corporation_id = p_corporation_id and c.client_request_id = nullif(p_payload ->> 'client_request_id', '')::uuid;
    if found then return v_id; end if;
    begin
      insert into public.credit_notes (workspace_id, corporation_id, invoice_id, client_id, issue_date, reason, subtotal, tax_total, total, client_request_id)
      values (v_ws, p_corporation_id, v_inv.id, v_inv.client_id, (p_payload ->> 'issue_date')::date, p_payload ->> 'reason',
        (p_payload ->> 'subtotal')::numeric, (p_payload ->> 'tax_total')::numeric, (p_payload ->> 'total')::numeric,
        nullif(p_payload ->> 'client_request_id', '')::uuid) returning id into v_id;
    exception when unique_violation then
      select c.id into v_id from public.credit_notes c where c.corporation_id = p_corporation_id and c.client_request_id = nullif(p_payload ->> 'client_request_id', '')::uuid;
      return v_id;
    end;
  else
    select * into v_cn from public.credit_notes c where c.corporation_id = p_corporation_id and c.id = v_id for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_cn.status <> 'draft' then raise exception 'Only a draft credit note can be edited.' using errcode = '42501'; end if;
    if p_payload ->> 'expected_row_version' is not null and (p_payload ->> 'expected_row_version')::bigint <> v_cn.row_version then
      raise exception 'This credit note was changed by someone else. Reload it and try again.' using errcode = '40001';
    end if;
    update public.credit_notes set invoice_id = v_inv.id, client_id = v_inv.client_id, issue_date = (p_payload ->> 'issue_date')::date,
      reason = p_payload ->> 'reason', subtotal = (p_payload ->> 'subtotal')::numeric, tax_total = (p_payload ->> 'tax_total')::numeric,
      total = (p_payload ->> 'total')::numeric where corporation_id = p_corporation_id and id = v_id;
  end if;
  delete from public.credit_note_lines where corporation_id = p_corporation_id and credit_note_id = v_id;
  for v_line in select e from pg_catalog.jsonb_array_elements(p_payload -> 'lines') e loop
    v_n := v_n + 1;
    for v_key in select k from pg_catalog.jsonb_object_keys(v_line) k loop
      if not (v_key = any (v_line_allowed)) then raise exception 'Unknown line field "%".', v_key using errcode = '22023'; end if;
    end loop;
    v_acct := nullif(v_line ->> 'revenue_account_id', '')::uuid;
    if v_acct is null then select a.id into v_acct from ledger.accounts a where a.corporation_id = p_corporation_id and a.system_key = 'revenue_services'; end if;
    if not exists (select 1 from ledger.accounts a where a.corporation_id = p_corporation_id and a.id = v_acct and a.account_type = 'revenue' and a.is_active
                    and (coalesce(a.system_key, '') in ('revenue_services', 'other_income') or not a.is_system)) then
      raise exception 'Line % needs an active revenue account.', v_n using errcode = '22023';
    end if;
    insert into public.credit_note_lines (workspace_id, corporation_id, credit_note_id, line_no, description, quantity, unit_price, line_total,
      tax_code, tax_rate, tax_amount, revenue_account_id)
    values (v_ws, p_corporation_id, v_id, v_n, v_line ->> 'description', (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'line_total')::numeric, v_line ->> 'tax_code', coalesce((v_line ->> 'tax_rate')::numeric, 0),
      coalesce((v_line ->> 'tax_amount')::numeric, 0), v_acct);
  end loop;
  perform private.assert_document_totals(p_corporation_id, 'credit_note', v_id);
  return v_id;
end $$;

create function workflow.issue_credit_note(p_actor_user_id uuid, p_corporation_id uuid, p_credit_note_id uuid, p_expected_row_version bigint default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_cn public.credit_notes; v_inv public.invoices; v_number text; v_balance numeric; v_applied numeric; v_entry uuid; v_lines jsonb; v_prior numeric;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  select * into v_cn from public.credit_notes c where c.corporation_id = p_corporation_id and c.id = p_credit_note_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_cn.status = 'issued' then return v_cn.issue_entry_id; end if;
  if p_expected_row_version is not null and p_expected_row_version <> v_cn.row_version then
    raise exception 'This credit note was changed by someone else. Reload it and try again.' using errcode = '40001';
  end if;
  if v_cn.total <= 0 then raise exception 'A credit note needs at least one line with an amount.' using errcode = '22023'; end if;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = v_cn.invoice_id for update;
  if v_inv.status <> 'issued' then raise exception 'The original invoice is not issued.' using errcode = '22023'; end if;
  select coalesce(sum(c.total), 0) into v_prior from public.credit_notes c
   where c.corporation_id = p_corporation_id and c.invoice_id = v_inv.id and c.status = 'issued';
  if v_prior + v_cn.total > v_inv.total then
    raise exception 'Credit notes cannot add up to more than the invoice total.' using errcode = '22023';
  end if;
  perform private.assert_document_totals(p_corporation_id, 'credit_note', p_credit_note_id);
  v_balance := private.invoice_balance(p_corporation_id, v_inv.id);
  v_applied := least(v_cn.total, v_balance);
  v_number := private.allocate_number(p_corporation_id, v_ws, 'credit_note', v_cn.issue_date);
  if v_applied > 0 then
    insert into public.credit_note_applications (workspace_id, corporation_id, credit_note_id, invoice_id, amount, applied_on, at_issue, client_request_id)
    values (v_ws, p_corporation_id, p_credit_note_id, v_inv.id, v_applied, v_cn.issue_date, true, pg_catalog.gen_random_uuid());
  end if;
  select coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('account_id', g.acct, 'debit', g.amt, 'tax_code', g.code) order by g.acct, g.code)
                     from (select l.revenue_account_id as acct, private.ledger_tax_code(l.tax_code, v_inv.place_of_supply_province, l.tax_rate) as code, sum(l.line_total) as amt
                             from public.credit_note_lines l where l.corporation_id = p_corporation_id and l.credit_note_id = p_credit_note_id
                            group by 1, 2 having sum(l.line_total) > 0) g), '[]'::jsonb) ||
         coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('system_key', 'gst_collected', 'debit', g.amt, 'tax_code', g.code) order by g.code)
                     from (select private.ledger_tax_code(l.tax_code, v_inv.place_of_supply_province, l.tax_rate) as code, sum(l.tax_amount) as amt
                             from public.credit_note_lines l where l.corporation_id = p_corporation_id and l.credit_note_id = p_credit_note_id
                            group by 1 having sum(l.tax_amount) > 0) g), '[]'::jsonb)
    into v_lines;
  if v_applied > 0 then v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'ar', 'credit', v_applied)); end if;
  if v_cn.total > v_applied then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'customer_credits', 'credit', v_cn.total - v_applied));
  end if;
  v_entry := ledger.post_entry(p_corporation_id, v_cn.issue_date, 'standard', 'credit_note', p_credit_note_id, 'issue',
    p_corporation_id::text || ':credit_note:' || p_credit_note_id::text || ':issue', v_lines, 'Credit note ' || v_number, 'R4', 1);
  update public.credit_notes set status = 'issued', credit_note_number = v_number, issued_at = pg_catalog.now(), issue_entry_id = v_entry
   where corporation_id = p_corporation_id and id = p_credit_note_id;
  update public.credit_note_applications set entry_id = v_entry where corporation_id = p_corporation_id and credit_note_id = p_credit_note_id and at_issue;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'credit_note.issued', 'credit_note', p_credit_note_id::text, null,
    pg_catalog.jsonb_build_object('number', v_number, 'total', v_cn.total, 'applied', v_applied, 'entry_id', v_entry));
  return v_entry;
end $$;

-- applying the unapplied part of a credit note to another invoice of the same client (Dr customer_credits, Cr ar)
create function workflow.apply_credit_note(p_actor_user_id uuid, p_corporation_id uuid, p_credit_note_id uuid, p_invoice_id uuid, p_amount numeric,
  p_applied_on date, p_client_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_cn public.credit_notes; v_inv public.invoices; v_id uuid; v_unapplied numeric; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  select a.id into v_id from public.credit_note_applications a where a.corporation_id = p_corporation_id and a.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'Enter an amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  select * into v_cn from public.credit_notes c where c.corporation_id = p_corporation_id and c.id = p_credit_note_id for update;
  if not found or v_cn.status <> 'issued' then raise exception 'Not found.' using errcode = 'P0002'; end if;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found or v_inv.status <> 'issued' or v_inv.client_id <> v_cn.client_id then
    raise exception 'Choose an issued invoice of the same client.' using errcode = '22023';
  end if;
  select u.unapplied into v_unapplied from public.credit_note_unapplied u where u.corporation_id = p_corporation_id and u.credit_note_id = p_credit_note_id;
  if p_amount > v_unapplied then raise exception 'Only % of this credit note is unapplied.', v_unapplied using errcode = '22023'; end if;
  if p_amount > private.invoice_balance(p_corporation_id, p_invoice_id) then
    raise exception 'That is more than the balance of the invoice.' using errcode = '22023';
  end if;
  insert into public.credit_note_applications (workspace_id, corporation_id, credit_note_id, invoice_id, amount, applied_on, at_issue, client_request_id)
  values (v_ws, p_corporation_id, p_credit_note_id, p_invoice_id, p_amount, p_applied_on, false, p_client_request_id) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, p_applied_on, 'standard', 'credit_note_application', v_id, 'apply',
    p_corporation_id::text || ':credit_note_application:' || v_id::text || ':apply',
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'customer_credits', 'debit', p_amount),
                                 pg_catalog.jsonb_build_object('system_key', 'ar', 'credit', p_amount)), 'Apply credit note', 'R4', 1);
  update public.credit_note_applications set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

-- ── grants and ownership ─────────────────────────────────────────────────────────────────────────────────────────────
grant execute on function
  workflow.save_invoice_draft(uuid, uuid, uuid, jsonb), workflow.delete_invoice_draft(uuid, uuid, uuid),
  workflow.issue_invoice(uuid, uuid, uuid, bigint), workflow.mark_invoice_sent(uuid, uuid, uuid),
  workflow.void_invoice(uuid, uuid, uuid, date, text), workflow.record_payment(uuid, uuid, jsonb),
  workflow.allocate_payment(uuid, uuid, uuid, uuid, numeric, date, uuid),
  workflow.save_credit_note_draft(uuid, uuid, uuid, jsonb), workflow.issue_credit_note(uuid, uuid, uuid, bigint),
  workflow.apply_credit_note(uuid, uuid, uuid, uuid, numeric, date, uuid)
  to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and (
      (n.nspname = 'workflow' and p.proname in ('save_invoice_draft','delete_invoice_draft','issue_invoice','mark_invoice_sent','void_invoice',
         'record_payment','allocate_payment','save_credit_note_draft','issue_credit_note','apply_credit_note'))
      or (n.nspname = 'private' and p.proname in ('ledger_tax_code','assert_document_totals','invoice_balance','allocate_number'))
      or (n.nspname = 'ledger' and p.proname in ('verify_invoice','verify_credit_note','verify_payment','verify_payment_allocation','verify_credit_application')))
  loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;
revoke create on schema private, workflow, ledger from nl_workflow;
