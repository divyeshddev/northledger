-- A credit note on an invoice that has a write-off may not exceed the balance still owed: the excess would be held as customer
-- credit and could then be refunded as cash the client never paid (found in the completion review, D-101).
grant create on schema workflow to nl_workflow;
set role nl_workflow;
create or replace function workflow.issue_credit_note(p_actor_user_id uuid, p_corporation_id uuid, p_credit_note_id uuid, p_lines jsonb, p_expected_row_version bigint default null)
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
  if v_cn.total > v_balance and exists (select 1 from public.invoice_write_offs w where w.corporation_id = p_corporation_id and w.invoice_id = v_inv.id) then
    raise exception 'This invoice has a write-off, so a credit note cannot be larger than what is still owed (%). Otherwise the excess would be held as a credit the client never paid for.', v_balance using errcode = '22023';
  end if;
  v_applied := least(v_cn.total, v_balance);
  v_number := private.allocate_number(p_corporation_id, v_ws, 'credit_note', v_cn.issue_date);
  if v_applied > 0 then
    insert into public.credit_note_applications (workspace_id, corporation_id, credit_note_id, invoice_id, amount, applied_on, at_issue, client_request_id)
    values (v_ws, p_corporation_id, p_credit_note_id, v_inv.id, v_applied, v_cn.issue_date, true, pg_catalog.gen_random_uuid());
  end if;
  v_entry := ledger.post_entry(p_corporation_id, v_cn.issue_date, 'standard', 'credit_note', p_credit_note_id, 'issue',
    p_corporation_id::text || ':credit_note:' || p_credit_note_id::text || ':issue', p_lines, 'Credit note ' || v_number, 'R4', 1);
  update public.credit_notes set status = 'issued', credit_note_number = v_number, issued_at = pg_catalog.now(), issue_entry_id = v_entry
   where corporation_id = p_corporation_id and id = p_credit_note_id;
  update public.credit_note_applications set entry_id = v_entry where corporation_id = p_corporation_id and credit_note_id = p_credit_note_id and at_issue;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'credit_note.issued', 'credit_note', p_credit_note_id::text, null,
    pg_catalog.jsonb_build_object('number', v_number, 'total', v_cn.total, 'applied', v_applied, 'entry_id', v_entry));
  return v_entry;
end $$;
reset role;
revoke create on schema workflow from nl_workflow;
