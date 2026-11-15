-- Phase 4 / 6: expense, unpaid bill, other income, transfer and shareholder-loan workflows with verifiers.
-- Lines are built here from stored rows; the business-use split was computed by packages/domain and is re-checked.

grant create on schema private, workflow, ledger to nl_workflow;

create function private.registered_on(p_corporation uuid, p_date date) returns boolean
language sql set search_path = '' as $$
  select exists (select 1 from public.corporation_gst_registrations g where g.corporation_id = p_corporation and g.registered
    and p_date between g.effective_from and coalesce(g.effective_to, date '9999-12-31'))
$$;

-- identities of a stored expense (control totals)
create function private.assert_expense_totals(p_corporation uuid, p_expense uuid) returns void
language plpgsql set search_path = '' as $$
declare e public.expenses; c public.expense_categories; v_meal_cap numeric; v_exp_itc numeric; v_exp_personal numeric; v_quick boolean;
begin
  select * into e from public.expenses x where x.corporation_id = p_corporation and x.id = p_expense;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  select * into c from public.expense_categories k where k.corporation_id = p_corporation and k.id = e.category_id;
  if not found or c.status <> 'active' then raise exception 'Choose an active expense category.' using errcode = '22023'; end if;
  if e.itc_amount > 0 and (e.tax_code <> 'gst_hst' or not private.registered_on(p_corporation, e.expense_date)) then
    raise exception 'No input tax credit can be claimed: the corporation is not registered for GST/HST on %.', e.expense_date using errcode = '22023';
  end if;
  if c.is_meal then
    select r.value into v_meal_cap from ref.expense_tax_rules r where r.rule_type = 'meals_itc_percent'
      and e.expense_date between r.effective_from and coalesce(r.effective_to, date '9999-12-31');
    if v_meal_cap is not null and e.itc_eligible_percentage > v_meal_cap then
      raise exception 'The input tax credit on meals and entertainment is limited to % percent.', v_meal_cap using errcode = '22023';
    end if;
    if e.review_status = 'none' then
      raise exception 'Meals and entertainment must be marked for review.' using errcode = '22023';
    end if;
  end if;
  select exists (select 1 from public.corporation_gst_methods m where m.corporation_id = p_corporation and m.method = 'quick'
    and e.expense_date between m.effective_from and coalesce(m.effective_to, date '9999-12-31')) into v_quick;
  v_exp_itc := pg_catalog.round(e.tax_amount * e.itc_eligible_percentage / 100 * e.business_use_percentage / 100, 2);
  if (v_quick and e.classification = 'operating') or not private.registered_on(p_corporation, e.expense_date) then
    v_exp_itc := 0;
  end if;
  if abs(e.itc_amount - v_exp_itc) > 0.01 then
    raise exception 'The input tax credit % does not match tax x ITC percent x business use (%).', e.itc_amount, v_exp_itc using errcode = '22023';
  end if;
  v_exp_personal := pg_catalog.round(e.total_amount * (100 - e.business_use_percentage) / 100, 2);
  if abs(e.personal_amount - v_exp_personal) > 0.01 then
    raise exception 'The personal share % does not match the business-use percentage (%).', e.personal_amount, v_exp_personal using errcode = '22023';
  end if;
  if v_quick and e.classification = 'operating' and e.itc_amount <> 0 then
    raise exception 'Under the Quick Method no input tax credit is claimed on operating expenses.' using errcode = '22023';
  end if;
  if e.personal_amount > 0 and e.paid_by_type <> 'shareholder' and e.personal_share_treatment = 'corporation_bears_review' and e.review_status = 'none' then
    raise exception 'A personal share borne by the corporation must be flagged for accountant review.' using errcode = '22023';
  end if;
  if e.business_use_percentage = 100 and e.personal_amount <> 0 then
    raise exception 'A fully business expense has no personal share.' using errcode = '22023';
  end if;
  if e.personal_amount > 0 and e.paid_by_type <> 'shareholder' and e.personal_share_treatment = 'charge_shareholder' and e.charged_shareholder_id is null then
    raise exception 'Choose the shareholder to charge for the personal share.' using errcode = '22023';
  end if;
  if e.paid_by_type = 'shareholder' and e.expense_amount + e.itc_amount = 0 then
    raise exception 'Nothing business-related was paid, so there is nothing to record.' using errcode = '22023';
  end if;
end $$;

create function ledger.verify_expense(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare e public.expenses; v_exp numeric; v_itc numeric; v_pers numeric; v_cr numeric; v_other integer; v_want_cr numeric; v_want_pers numeric;
begin
  select * into e from public.expenses x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source expense not found in this corporation' using errcode = '22023'; end if;
  if p_event = 'void' then
    if p_kind <> 'reversal' then raise exception 'a void is a reversal' using errcode = '22023'; end if;
    return;
  end if;
  if p_event <> 'post' or p_kind <> 'standard' or p_entry_date is distinct from e.expense_date then
    raise exception 'the entry date must equal the expense date' using errcode = '22023';
  end if;
  perform private.assert_expense_totals(p_corporation, p_source_id);
  select coalesce(sum(x.debit) filter (where a.account_type = 'expense' and a.system_key is distinct from 'benefit_review' or a.system_key = 'capital_assets'), 0),
         coalesce(sum(x.debit) filter (where a.system_key = 'itc_receivable'), 0),
         coalesce(sum(x.debit) filter (where a.system_key = 'benefit_review' or a.system_key like 'shareholder\_loan:%'), 0),
         coalesce(sum(x.credit), 0),
         count(*) filter (where not (a.account_type = 'expense' or coalesce(a.system_key, '') in ('capital_assets', 'itc_receivable', 'ap')
                                     or coalesce(a.system_key, '') like 'shareholder\_loan:%' or coalesce(a.system_key, '') like 'bank:%' or coalesce(a.system_key, '') like 'card:%'))
    into v_exp, v_itc, v_pers, v_cr, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  v_want_cr := case when e.paid_by_type = 'shareholder' then e.expense_amount + e.itc_amount else e.total_amount end;
  v_want_pers := e.personal_amount;
  if e.paid_by_type = 'shareholder' then
    v_want_pers := 0;
  end if;
  if v_exp <> e.expense_amount or v_itc <> e.itc_amount or v_pers <> v_want_pers or v_cr <> v_want_cr or v_other <> 0 then
    raise exception 'control total: the expense entry does not match the expense (expense %, credit %, ITC %)', v_exp, v_cr, v_itc using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_expense_payment(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare p public.expense_payments; v_bank uuid; v_dr numeric; v_cr numeric; v_other integer;
begin
  select * into p from public.expense_payments x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source payment not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'pay' or p_kind <> 'standard' or p_entry_date is distinct from p.payment_date then
    raise exception 'the entry date must equal the payment date' using errcode = '22023';
  end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = p.bank_account_id;
  select coalesce(sum(x.debit) filter (where a.system_key = 'ap'), 0), coalesce(sum(x.credit) filter (where x.account_id = v_bank), 0),
         count(*) filter (where coalesce(a.system_key, '') <> 'ap' and x.account_id <> v_bank)
    into v_dr, v_cr, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> p.amount or v_cr <> p.amount or v_other <> 0 then raise exception 'control total: the bill payment entry does not match' using errcode = 'NL013'; end if;
end $$;

create function ledger.verify_other_income(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare o public.other_income; v_bank uuid; v_dr numeric; v_inc numeric; v_tax numeric; v_other integer;
begin
  select * into o from public.other_income x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'receive' or p_kind <> 'standard' or p_entry_date is distinct from o.received_date then
    raise exception 'the entry date must equal the date received' using errcode = '22023';
  end if;
  if o.tax_amount > 0 and not private.registered_on(p_corporation, o.received_date) then
    raise exception 'The corporation is not registered for GST/HST on %.', o.received_date using errcode = '22023';
  end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = o.bank_account_id;
  select coalesce(sum(x.debit) filter (where x.account_id = v_bank), 0), coalesce(sum(x.credit) filter (where a.system_key = 'other_income'), 0),
         coalesce(sum(x.credit) filter (where a.system_key = 'gst_collected'), 0),
         count(*) filter (where x.account_id <> v_bank and coalesce(a.system_key, '') not in ('other_income', 'gst_collected'))
    into v_dr, v_inc, v_tax, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> o.amount + o.tax_amount or v_inc <> o.amount or v_tax <> o.tax_amount or v_other <> 0 then
    raise exception 'control total: the other income entry does not match' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_bank_transfer(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare t public.bank_transfers; v_from uuid; v_to uuid; v_dr numeric; v_cr numeric;
begin
  select * into t from public.bank_transfers x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'transfer' or p_kind <> 'standard' or p_entry_date is distinct from t.transfer_date then
    raise exception 'the entry date must equal the transfer date' using errcode = '22023';
  end if;
  select b.ledger_account_id into v_from from public.bank_accounts b where b.corporation_id = p_corporation and b.id = t.from_account_id;
  select b.ledger_account_id into v_to from public.bank_accounts b where b.corporation_id = p_corporation and b.id = t.to_account_id;
  select coalesce(sum(x.debit) filter (where x.account_id = v_to), 0), coalesce(sum(x.credit) filter (where x.account_id = v_from), 0)
    into v_dr, v_cr from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric);
  if v_dr <> t.amount or v_cr <> t.amount or pg_catalog.jsonb_array_length(p_lines) <> 2 then
    raise exception 'control total: the transfer entry does not match' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_shareholder_loan_transaction(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare t public.shareholder_loan_transactions; v_bank uuid; v_loan uuid; v_bank_amt numeric; v_loan_amt numeric;
begin
  select * into t from public.shareholder_loan_transactions x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'record' or p_kind <> 'standard' or p_entry_date is distinct from t.transaction_date then
    raise exception 'the entry date must equal the transaction date' using errcode = '22023';
  end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = t.bank_account_id;
  select s.ledger_account_id into v_loan from public.shareholders s where s.corporation_id = p_corporation and s.id = t.shareholder_id;
  select coalesce(sum(case when t.action = 'put_in' then x.debit else x.credit end) filter (where x.account_id = v_bank), 0),
         coalesce(sum(case when t.action = 'put_in' then x.credit else x.debit end) filter (where x.account_id = v_loan), 0)
    into v_bank_amt, v_loan_amt from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric);
  if v_bank_amt <> t.amount or v_loan_amt <> t.amount or pg_catalog.jsonb_array_length(p_lines) <> 2 then
    raise exception 'control total: the shareholder loan entry does not match' using errcode = 'NL013';
  end if;
end $$;

insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('expense', 'Expense post (R6/R7/R8b) and void', 'ledger.verify_expense(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard', 'reversal'], true),
  ('expense_payment', 'Payment of an unpaid bill (R6b)', 'ledger.verify_expense_payment(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('other_income', 'Other income (R17)', 'ledger.verify_other_income(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('bank_transfer', 'Transfer between accounts (R16)', 'ledger.verify_bank_transfer(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('shareholder_loan_transaction', 'Shareholder loan quick action (R8/R9/R9b)', 'ledger.verify_shareholder_loan_transaction(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true);

-- ── expense draft ────────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.save_expense_draft(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid := p_expense_id; v_e public.expenses; v_key text;
  v_allowed text[] := array['supplier_id','supplier_reference','expense_date','description','category_id','amount_before_tax','tax_amount','total_amount',
    'tax_code','itc_eligible_percentage','business_use_percentage','deductible_percentage','classification','personal_share_treatment','expense_amount',
    'itc_amount','personal_amount','paid_by_type','paid_by_bank_account_id','paid_by_shareholder_id','charged_shareholder_id','payment_date','review_status',
    'notes','client_id','contract_id','client_request_id','expected_row_version'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  if v_id is null then
    select x.id into v_id from public.expenses x where x.corporation_id = p_corporation_id and x.client_request_id = nullif(p_payload ->> 'client_request_id', '')::uuid;
    if found then return v_id; end if;
  else
    select * into v_e from public.expenses x where x.corporation_id = p_corporation_id and x.id = v_id for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_e.status <> 'draft' then raise exception 'Only a draft expense can be edited.' using errcode = '42501'; end if;
    if p_payload ->> 'expected_row_version' is not null and (p_payload ->> 'expected_row_version')::bigint <> v_e.row_version then
      raise exception 'This expense was changed by someone else. Reload it and try again.' using errcode = '40001';
    end if;
  end if;
  if v_id is null then
    insert into public.expenses (workspace_id, corporation_id, supplier_id, supplier_reference, expense_date, description, category_id, amount_before_tax,
      tax_amount, total_amount, tax_code, itc_eligible_percentage, business_use_percentage, deductible_percentage, classification, personal_share_treatment,
      expense_amount, itc_amount, personal_amount, paid_by_type, paid_by_bank_account_id, paid_by_shareholder_id, charged_shareholder_id, payment_date,
      review_status, notes, client_id, contract_id, client_request_id)
    values (v_ws, p_corporation_id, nullif(p_payload ->> 'supplier_id', '')::uuid, p_payload ->> 'supplier_reference', (p_payload ->> 'expense_date')::date,
      p_payload ->> 'description', (p_payload ->> 'category_id')::uuid, (p_payload ->> 'amount_before_tax')::numeric, coalesce((p_payload ->> 'tax_amount')::numeric, 0),
      (p_payload ->> 'total_amount')::numeric, coalesce(p_payload ->> 'tax_code', 'none'), coalesce((p_payload ->> 'itc_eligible_percentage')::numeric, 100),
      coalesce((p_payload ->> 'business_use_percentage')::numeric, 100), coalesce((p_payload ->> 'deductible_percentage')::numeric, 100),
      coalesce(p_payload ->> 'classification', 'operating'), coalesce(p_payload ->> 'personal_share_treatment', 'charge_shareholder'),
      (p_payload ->> 'expense_amount')::numeric, (p_payload ->> 'itc_amount')::numeric, (p_payload ->> 'personal_amount')::numeric,
      p_payload ->> 'paid_by_type', nullif(p_payload ->> 'paid_by_bank_account_id', '')::uuid, nullif(p_payload ->> 'paid_by_shareholder_id', '')::uuid,
      nullif(p_payload ->> 'charged_shareholder_id', '')::uuid, nullif(p_payload ->> 'payment_date', '')::date, coalesce(p_payload ->> 'review_status', 'none'),
      p_payload ->> 'notes', nullif(p_payload ->> 'client_id', '')::uuid, nullif(p_payload ->> 'contract_id', '')::uuid,
      nullif(p_payload ->> 'client_request_id', '')::uuid) returning id into v_id;
  else
    update public.expenses set supplier_id = nullif(p_payload ->> 'supplier_id', '')::uuid, supplier_reference = p_payload ->> 'supplier_reference',
      expense_date = (p_payload ->> 'expense_date')::date, description = p_payload ->> 'description', category_id = (p_payload ->> 'category_id')::uuid,
      amount_before_tax = (p_payload ->> 'amount_before_tax')::numeric, tax_amount = coalesce((p_payload ->> 'tax_amount')::numeric, 0),
      total_amount = (p_payload ->> 'total_amount')::numeric, tax_code = coalesce(p_payload ->> 'tax_code', 'none'),
      itc_eligible_percentage = coalesce((p_payload ->> 'itc_eligible_percentage')::numeric, 100),
      business_use_percentage = coalesce((p_payload ->> 'business_use_percentage')::numeric, 100),
      deductible_percentage = coalesce((p_payload ->> 'deductible_percentage')::numeric, 100), classification = coalesce(p_payload ->> 'classification', 'operating'),
      personal_share_treatment = coalesce(p_payload ->> 'personal_share_treatment', 'charge_shareholder'),
      expense_amount = (p_payload ->> 'expense_amount')::numeric, itc_amount = (p_payload ->> 'itc_amount')::numeric, personal_amount = (p_payload ->> 'personal_amount')::numeric,
      paid_by_type = p_payload ->> 'paid_by_type', paid_by_bank_account_id = nullif(p_payload ->> 'paid_by_bank_account_id', '')::uuid,
      paid_by_shareholder_id = nullif(p_payload ->> 'paid_by_shareholder_id', '')::uuid, charged_shareholder_id = nullif(p_payload ->> 'charged_shareholder_id', '')::uuid,
      payment_date = nullif(p_payload ->> 'payment_date', '')::date, review_status = coalesce(p_payload ->> 'review_status', 'none'), notes = p_payload ->> 'notes',
      client_id = nullif(p_payload ->> 'client_id', '')::uuid, contract_id = nullif(p_payload ->> 'contract_id', '')::uuid
     where corporation_id = p_corporation_id and id = v_id;
  end if;
  return v_id;
exception when unique_violation then
  select x.id into v_id from public.expenses x where x.corporation_id = p_corporation_id and x.client_request_id = nullif(p_payload ->> 'client_request_id', '')::uuid;
  if v_id is null then raise; end if;
  return v_id;
end $$;

create function workflow.delete_expense_draft(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_e public.expenses;
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write');
  select * into v_e from public.expenses x where x.corporation_id = p_corporation_id and x.id = p_expense_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_e.status <> 'draft' then raise exception 'Only a draft can be deleted. Void a posted expense instead.' using errcode = '42501'; end if;
  delete from public.expense_documents where corporation_id = p_corporation_id and expense_id = p_expense_id;
  delete from public.expenses where corporation_id = p_corporation_id and id = p_expense_id;
end $$;

create function workflow.attach_expense_receipt(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid, p_document_id uuid, p_attach boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  perform 1 from public.expenses x where x.corporation_id = p_corporation_id and x.id = p_expense_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if p_attach then
    perform 1 from public.documents d where d.corporation_id = p_corporation_id and d.id = p_document_id and d.status = 'available';
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    insert into public.expense_documents (workspace_id, corporation_id, expense_id, document_id) values (v_ws, p_corporation_id, p_expense_id, p_document_id)
      on conflict do nothing;
  else
    delete from public.expense_documents where corporation_id = p_corporation_id and expense_id = p_expense_id and document_id = p_document_id;
  end if;
end $$;

-- ── post (R6 / R7 / R8b) ─────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.post_expense(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid, p_expected_row_version bigint default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; e public.expenses; c public.expense_categories; v_debit_acct uuid; v_lines jsonb; v_cr uuid; v_loan uuid; v_entry uuid; v_tax_label text;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  select * into e from public.expenses x where x.corporation_id = p_corporation_id and x.id = p_expense_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if e.status = 'posted' then return e.posted_entry_id; end if;
  if e.status <> 'draft' then raise exception 'This expense is void.' using errcode = '42501'; end if;
  if p_expected_row_version is not null and p_expected_row_version <> e.row_version then
    raise exception 'This expense was changed by someone else. Reload it and try again.' using errcode = '40001';
  end if;
  perform private.assert_expense_totals(p_corporation_id, p_expense_id);
  select * into c from public.expense_categories k where k.corporation_id = p_corporation_id and k.id = e.category_id;
  if e.classification = 'capital' then
    select a.id into v_debit_acct from ledger.accounts a where a.corporation_id = p_corporation_id and a.system_key = 'capital_assets';
  else
    v_debit_acct := c.ledger_account_id;
  end if;
  v_tax_label := case when e.tax_code = 'gst_hst' then 'gst_hst' else null end;
  v_lines := '[]'::jsonb;
  if e.expense_amount > 0 then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_debit_acct, 'debit', e.expense_amount, 'tax_code', v_tax_label));
  end if;
  if e.itc_amount > 0 then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'itc_receivable', 'debit', e.itc_amount, 'tax_code', v_tax_label));
  end if;
  if e.paid_by_type <> 'shareholder' and e.personal_amount > 0 then
    if e.personal_share_treatment = 'charge_shareholder' then
      v_loan := private.ensure_record_account(p_corporation_id, 'shareholder', e.charged_shareholder_id);
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_loan, 'debit', e.personal_amount, 'shareholder_id', e.charged_shareholder_id));
    else
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'benefit_review', 'debit', e.personal_amount));
    end if;
  end if;
  if e.paid_by_type = 'bank_account' then
    v_cr := private.ensure_record_account(p_corporation_id, 'bank', e.paid_by_bank_account_id);
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_cr, 'credit', e.total_amount));
  elsif e.paid_by_type = 'unpaid' then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'ap', 'credit', e.total_amount));
  else
    v_cr := private.ensure_record_account(p_corporation_id, 'shareholder', e.paid_by_shareholder_id);
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_cr, 'credit', e.expense_amount + e.itc_amount,
      'shareholder_id', e.paid_by_shareholder_id));
  end if;
  v_entry := ledger.post_entry(p_corporation_id, e.expense_date, 'standard', 'expense', p_expense_id, 'post',
    p_corporation_id::text || ':expense:' || p_expense_id::text || ':post', v_lines, pg_catalog.left(e.description, 200), 'R6', 1);
  update public.expenses set status = 'posted', posted_entry_id = v_entry where corporation_id = p_corporation_id and id = p_expense_id;
  if e.classification = 'capital' then
    insert into public.capital_assets (workspace_id, corporation_id, source_expense_id, description, acquisition_date, cost, tax_paid, supplier_id)
    values (v_ws, p_corporation_id, p_expense_id, e.description, e.expense_date, e.expense_amount, e.tax_amount, e.supplier_id);
  end if;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'expense.posted', 'expense', p_expense_id::text, null,
    pg_catalog.jsonb_build_object('total', e.total_amount, 'entry_id', v_entry));
  return v_entry;
end $$;

create function workflow.void_expense(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid, p_void_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; e public.expenses; v_entry uuid; v_lp record;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  select * into e from public.expenses x where x.corporation_id = p_corporation_id and x.id = p_expense_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if e.status = 'void' then return e.void_entry_id; end if;
  if e.status <> 'posted' then raise exception 'Only a posted expense can be voided.' using errcode = '22023'; end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'Give a reason of at least 5 characters.' using errcode = '22023'; end if;
  if p_void_date < e.expense_date then raise exception 'The void date cannot be before the expense date.' using errcode = '22023'; end if;
  if exists (select 1 from public.expense_payments p where p.corporation_id = p_corporation_id and p.expense_id = p_expense_id) then
    raise exception 'This bill has payments. Void is not available once a payment was recorded.' using errcode = '22023';
  end if;
  select lp.problem into v_lp from ledger.lock_period_for_posting(p_corporation_id, e.expense_date) lp;
  if v_lp.problem <> 'none' then perform ledger.raise_period_problem(v_lp.problem, e.expense_date); end if;
  v_entry := ledger.post_entry(p_corporation_id, p_void_date, 'reversal', 'expense', p_expense_id, 'void',
    p_corporation_id::text || ':expense:' || p_expense_id::text || ':void', ledger.reversal_lines(p_corporation_id, e.posted_entry_id),
    'Void expense', 'R20', 1, e.posted_entry_id);
  delete from public.capital_assets where corporation_id = p_corporation_id and source_expense_id = p_expense_id and disposal_date is null;
  update public.expenses set status = 'void', void_reason = btrim(p_reason), void_entry_id = v_entry where corporation_id = p_corporation_id and id = p_expense_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'expense.voided', 'expense', p_expense_id::text, null, pg_catalog.jsonb_build_object('reason', btrim(p_reason)));
  return v_entry;
end $$;

create function workflow.review_expense(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid, p_review_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.review');
  if p_review_status not in ('reviewed', 'review_required') then raise exception 'Invalid review status.' using errcode = '22023'; end if;
  update public.expenses set review_status = p_review_status where corporation_id = p_corporation_id and id = p_expense_id and status <> 'void';
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
end $$;

create function workflow.pay_expense(p_actor_user_id uuid, p_corporation_id uuid, p_expense_id uuid, p_bank_account_id uuid, p_payment_date date,
  p_amount numeric, p_reference text, p_client_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; e public.expenses; v_id uuid; v_bank uuid; v_balance numeric; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  select p.id into v_id from public.expense_payments p where p.corporation_id = p_corporation_id and p.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then raise exception 'Enter an amount greater than zero, to the cent.' using errcode = '22023'; end if;
  select * into e from public.expenses x where x.corporation_id = p_corporation_id and x.id = p_expense_id for update;
  if not found or e.status <> 'posted' or e.paid_by_type <> 'unpaid' then raise exception 'Only a posted, unpaid bill can be paid.' using errcode = '22023'; end if;
  if p_payment_date < e.expense_date then raise exception 'A payment cannot be dated before the bill.' using errcode = '22023'; end if;
  select b.unpaid_balance into v_balance from public.expense_balances b where b.corporation_id = p_corporation_id and b.expense_id = p_expense_id;
  if p_amount > v_balance then raise exception 'That is more than the unpaid balance of %.', v_balance using errcode = '22023'; end if;
  perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = p_bank_account_id and b.status = 'active';
  if not found then raise exception 'Choose an active bank or card account.' using errcode = '22023'; end if;
  v_bank := private.ensure_record_account(p_corporation_id, 'bank', p_bank_account_id);
  insert into public.expense_payments (workspace_id, corporation_id, expense_id, bank_account_id, payment_date, amount, reference, client_request_id)
  values (v_ws, p_corporation_id, p_expense_id, p_bank_account_id, p_payment_date, p_amount, p_reference, p_client_request_id) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, p_payment_date, 'standard', 'expense_payment', v_id, 'pay',
    p_corporation_id::text || ':expense_payment:' || v_id::text || ':pay',
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'ap', 'debit', p_amount), pg_catalog.jsonb_build_object('account_id', v_bank, 'credit', p_amount)),
    'Pay bill', 'R6b', 1);
  update public.expense_payments set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

-- ── other income, transfers, shareholder loan ────────────────────────────────────────────────────────────────────────
create function workflow.record_other_income(p_actor_user_id uuid, p_corporation_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid; v_bank uuid; v_amount numeric; v_tax numeric; v_date date; v_req uuid; v_lines jsonb; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
  v_req := (p_payload ->> 'client_request_id')::uuid;
  select o.id into v_id from public.other_income o where o.corporation_id = p_corporation_id and o.client_request_id = v_req;
  if found then return v_id; end if;
  v_amount := (p_payload ->> 'amount')::numeric; v_tax := coalesce((p_payload ->> 'tax_amount')::numeric, 0); v_date := (p_payload ->> 'received_date')::date;
  if v_amount is null or v_amount <= 0 then raise exception 'Enter an amount greater than zero.' using errcode = '22023'; end if;
  perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = (p_payload ->> 'bank_account_id')::uuid and b.status = 'active'
    and b.account_type not in ('credit_card', 'line_of_credit');
  if not found then raise exception 'Choose the active bank account the money was received into.' using errcode = '22023'; end if;
  v_bank := private.ensure_record_account(p_corporation_id, 'bank', (p_payload ->> 'bank_account_id')::uuid);
  insert into public.other_income (workspace_id, corporation_id, received_date, bank_account_id, description, amount, tax_amount, client_request_id)
  values (v_ws, p_corporation_id, v_date, (p_payload ->> 'bank_account_id')::uuid, p_payload ->> 'description', v_amount, v_tax, v_req) returning id into v_id;
  v_lines := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_bank, 'debit', v_amount + v_tax),
                                          pg_catalog.jsonb_build_object('system_key', 'other_income', 'credit', v_amount));
  if v_tax > 0 then v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'gst_collected', 'credit', v_tax, 'tax_code', 'gst_hst')); end if;
  v_entry := ledger.post_entry(p_corporation_id, v_date, 'standard', 'other_income', v_id, 'receive',
    p_corporation_id::text || ':other_income:' || v_id::text || ':receive', v_lines, pg_catalog.left(p_payload ->> 'description', 200), 'R17', 1);
  update public.other_income set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

create function workflow.record_bank_transfer(p_actor_user_id uuid, p_corporation_id uuid, p_date date, p_from uuid, p_to uuid, p_amount numeric, p_memo text, p_client_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid; v_from uuid; v_to uuid; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'bank_account.write') g;
  select t.id into v_id from public.bank_transfers t where t.corporation_id = p_corporation_id and t.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_from = p_to or p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'Choose two different accounts and an amount greater than zero.' using errcode = '22023';
  end if;
  if (select count(*) from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id in (p_from, p_to) and b.status = 'active') <> 2 then
    raise exception 'Choose two active accounts.' using errcode = '22023';
  end if;
  v_from := private.ensure_record_account(p_corporation_id, 'bank', p_from); v_to := private.ensure_record_account(p_corporation_id, 'bank', p_to);
  insert into public.bank_transfers (workspace_id, corporation_id, transfer_date, from_account_id, to_account_id, amount, memo, client_request_id)
  values (v_ws, p_corporation_id, p_date, p_from, p_to, p_amount, p_memo, p_client_request_id) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, p_date, 'standard', 'bank_transfer', v_id, 'transfer',
    p_corporation_id::text || ':bank_transfer:' || v_id::text || ':transfer',
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_to, 'debit', p_amount), pg_catalog.jsonb_build_object('account_id', v_from, 'credit', p_amount)),
    'Transfer between accounts', 'R16', 1);
  update public.bank_transfers set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

create function workflow.shareholder_loan_action(p_actor_user_id uuid, p_corporation_id uuid, p_shareholder_id uuid, p_action text, p_date date,
  p_bank_account_id uuid, p_amount numeric, p_memo text, p_client_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid; v_bank uuid; v_loan uuid; v_entry uuid; v_lines jsonb;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'shareholder_loan.write') g;
  select t.id into v_id from public.shareholder_loan_transactions t where t.corporation_id = p_corporation_id and t.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_action not in ('put_in', 'took_out', 'personal_spend') or p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'Choose an action and an amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = p_bank_account_id and b.status = 'active';
  if not found then raise exception 'Choose an active bank or card account.' using errcode = '22023'; end if;
  perform 1 from public.shareholders s where s.corporation_id = p_corporation_id and s.id = p_shareholder_id and s.status = 'active';
  if not found then raise exception 'Choose an active shareholder.' using errcode = '22023'; end if;
  v_bank := private.ensure_record_account(p_corporation_id, 'bank', p_bank_account_id);
  v_loan := private.ensure_record_account(p_corporation_id, 'shareholder', p_shareholder_id);
  insert into public.shareholder_loan_transactions (workspace_id, corporation_id, shareholder_id, action, transaction_date, bank_account_id, amount, memo, client_request_id)
  values (v_ws, p_corporation_id, p_shareholder_id, p_action, p_date, p_bank_account_id, p_amount, p_memo, p_client_request_id) returning id into v_id;
  if p_action = 'put_in' then
    v_lines := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_bank, 'debit', p_amount),
      pg_catalog.jsonb_build_object('account_id', v_loan, 'credit', p_amount, 'shareholder_id', p_shareholder_id));
  else
    v_lines := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_loan, 'debit', p_amount, 'shareholder_id', p_shareholder_id),
      pg_catalog.jsonb_build_object('account_id', v_bank, 'credit', p_amount));
  end if;
  v_entry := ledger.post_entry(p_corporation_id, p_date, 'standard', 'shareholder_loan_transaction', v_id, 'record',
    p_corporation_id::text || ':shareholder_loan_transaction:' || v_id::text || ':record', v_lines,
    case p_action when 'put_in' then 'Money put in by shareholder' when 'took_out' then 'Money taken out by shareholder' else 'Personal spending with corporate funds' end,
    case p_action when 'put_in' then 'R9' when 'took_out' then 'R9b' else 'R8' end, 1);
  update public.shareholder_loan_transactions set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

grant execute on function
  workflow.save_expense_draft(uuid, uuid, uuid, jsonb), workflow.delete_expense_draft(uuid, uuid, uuid),
  workflow.attach_expense_receipt(uuid, uuid, uuid, uuid, boolean), workflow.post_expense(uuid, uuid, uuid, bigint),
  workflow.void_expense(uuid, uuid, uuid, date, text), workflow.review_expense(uuid, uuid, uuid, text),
  workflow.pay_expense(uuid, uuid, uuid, uuid, date, numeric, text, uuid), workflow.record_other_income(uuid, uuid, jsonb),
  workflow.record_bank_transfer(uuid, uuid, date, uuid, uuid, numeric, text, uuid),
  workflow.shareholder_loan_action(uuid, uuid, uuid, text, date, uuid, numeric, text, uuid) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and (
      (n.nspname = 'workflow' and p.proname in ('save_expense_draft','delete_expense_draft','attach_expense_receipt','post_expense','void_expense',
         'review_expense','pay_expense','record_other_income','record_bank_transfer','shareholder_loan_action'))
      or (n.nspname = 'private' and p.proname in ('registered_on','assert_expense_totals'))
      or (n.nspname = 'ledger' and p.proname in ('verify_expense','verify_expense_payment','verify_other_income','verify_bank_transfer','verify_shareholder_loan_transaction')))
  loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;
revoke create on schema private, workflow, ledger from nl_workflow;
