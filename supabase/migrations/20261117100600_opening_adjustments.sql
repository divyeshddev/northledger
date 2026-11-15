-- Phase 4 / 7: opening-balance posting (R14) and free-form adjusting entries (R19).
grant create on schema private, workflow, ledger to nl_workflow;
grant update (status, posted_entry_id) on public.opening_balance_sets to nl_workflow;
create policy opening_balance_sets_workflow_update on public.opening_balance_sets for update to nl_workflow using (true) with check (true);

create function ledger.verify_opening_balance_set(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare s public.opening_balance_sets; v_lines numeric; v_posted numeric;
begin
  select * into s from public.opening_balance_sets x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'post' or p_kind <> 'opening' or p_entry_date is distinct from s.as_of_date then
    raise exception 'the entry date must equal the opening balance date' using errcode = '22023';
  end if;
  select coalesce(sum(l.amount), 0) into v_lines from public.opening_balance_lines l where l.corporation_id = p_corporation and l.opening_balance_set_id = p_source_id;
  select coalesce(sum(x.debit + x.credit), 0) into v_posted
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id where coalesce(a.system_key, '') <> 'opening_balance_equity';
  if v_posted <> v_lines then raise exception 'control total: the opening entry does not match the opening balance lines' using errcode = 'NL013'; end if;
end $$;
insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('opening_balance_set', 'Opening balances (R14)', 'ledger.verify_opening_balance_set(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['opening'], true);

-- One entry per set; the difference goes to opening_balance_equity. Receivables are posted to the control account without invoices
-- (a stated limit: aging by invoice needs opening invoices). "Other asset/liability" lines are refused: they need an accountant's entry.
create function workflow.post_opening_balances(p_actor_user_id uuid, p_corporation_id uuid, p_set_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; s public.opening_balance_sets; l record; v_lines jsonb := '[]'::jsonb; v_acct uuid; v_dr numeric := 0; v_cr numeric := 0; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'opening_balance.write') g;
  select * into s from public.opening_balance_sets x where x.corporation_id = p_corporation_id and x.id = p_set_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if s.status = 'posted' then return s.posted_entry_id; end if;
  if s.status <> 'draft' or s.deferred_to_accountant then raise exception 'This opening balance set cannot be posted.' using errcode = '22023'; end if;
  for l in select * from public.opening_balance_lines x where x.corporation_id = p_corporation_id and x.opening_balance_set_id = p_set_id and x.amount > 0 order by x.created_at, x.id loop
    if l.line_type in ('other_asset', 'other_liability') then
      raise exception 'Other assets and liabilities cannot be posted from here. Ask your accountant to enter them as an adjusting entry.' using errcode = '22023';
    end if;
    if l.line_type = 'bank_balance' then
      v_acct := private.ensure_record_account(p_corporation_id, 'bank', l.bank_account_id);
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_acct, 'debit', l.amount)); v_dr := v_dr + l.amount;
    elsif l.line_type = 'card_balance_owing' then
      v_acct := private.ensure_record_account(p_corporation_id, 'bank', l.bank_account_id);
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_acct, 'credit', l.amount)); v_cr := v_cr + l.amount;
    elsif l.line_type = 'receivables' then
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'ar', 'debit', l.amount)); v_dr := v_dr + l.amount;
    elsif l.line_type = 'gst_hst_receivable' then
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'itc_receivable', 'debit', l.amount)); v_dr := v_dr + l.amount;
    elsif l.line_type = 'gst_hst_payable' then
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'gst_net_payable', 'credit', l.amount)); v_cr := v_cr + l.amount;
    elsif l.line_type = 'shareholder_loan_owed_to_shareholder' then
      v_acct := private.ensure_record_account(p_corporation_id, 'shareholder', l.shareholder_id);
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_acct, 'credit', l.amount, 'shareholder_id', l.shareholder_id)); v_cr := v_cr + l.amount;
    elsif l.line_type = 'shareholder_loan_owed_by_shareholder' then
      v_acct := private.ensure_record_account(p_corporation_id, 'shareholder', l.shareholder_id);
      v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('account_id', v_acct, 'debit', l.amount, 'shareholder_id', l.shareholder_id)); v_dr := v_dr + l.amount;
    end if;
  end loop;
  if pg_catalog.jsonb_array_length(v_lines) = 0 then raise exception 'There are no opening balances to post.' using errcode = '22023'; end if;
  if v_dr > v_cr then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'opening_balance_equity', 'credit', v_dr - v_cr));
  elsif v_cr > v_dr then
    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('system_key', 'opening_balance_equity', 'debit', v_cr - v_dr));
  else
    raise exception 'The opening balances net to zero, so there is nothing to post.' using errcode = '22023';
  end if;
  v_entry := ledger.post_entry(p_corporation_id, s.as_of_date, 'opening', 'opening_balance_set', p_set_id, 'post',
    p_corporation_id::text || ':opening_balance_set:' || p_set_id::text || ':post', v_lines, 'Opening balances', 'R14', 1);
  update public.opening_balance_sets set status = 'posted', posted_entry_id = v_entry where corporation_id = p_corporation_id and id = p_set_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'opening_balances.posted', 'opening_balance_set', p_set_id::text, null, pg_catalog.jsonb_build_object('entry_id', v_entry));
  return v_entry;
end $$;

-- A free-form adjusting entry (Owner and Accountant). It can never touch a control account (post_entry refuses them for source 'manual').
create function workflow.post_adjustment(p_actor_user_id uuid, p_corporation_id uuid, p_request_id uuid, p_date date, p_description text, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'journal.adjust') g;
  if p_description is null or char_length(btrim(p_description)) < 5 then raise exception 'Describe the adjustment (at least 5 characters).' using errcode = '22023'; end if;
  v_entry := ledger.post_entry(p_corporation_id, p_date, 'adjustment', 'manual', p_request_id, 'post',
    p_corporation_id::text || ':manual:' || p_request_id::text || ':post', p_lines, btrim(p_description), 'R19', 1);
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'journal.adjusted', 'journal_entry', v_entry::text, null, pg_catalog.jsonb_build_object('description', btrim(p_description)));
  return v_entry;
end $$;

grant execute on function workflow.post_opening_balances(uuid, uuid, uuid), workflow.post_adjustment(uuid, uuid, uuid, date, text, jsonb) to service_role;
alter function ledger.verify_opening_balance_set(uuid, uuid, text, date, text, jsonb) owner to nl_workflow;
alter function workflow.post_opening_balances(uuid, uuid, uuid) owner to nl_workflow;
alter function workflow.post_adjustment(uuid, uuid, uuid, date, text, jsonb) owner to nl_workflow;
revoke create on schema private, workflow, ledger from nl_workflow;
