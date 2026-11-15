-- Phase 4 follow-up: the three ways money leaves the receivables side that were postponed in D-100.
--   payment void  (reversal of R3: the receipt entry and every later allocation entry)
--   write-off     (R5: Dr bad_debt, Cr ar; always flagged review_required; no GST/HST adjustment is computed)
--   refund        (R3r / R4r: money paid back out of an UNAPPLIED receipt or an unapplied credit note)
-- Changes to earlier artefacts (disclosed in STATUS): payments gain void columns; the views invoice_balances,
-- payment_unapplied and credit_note_unapplied and the function private.invoice_balance are replaced (same columns, new
-- terms); verify_payment / verify_payment_allocation accept a 'void' reversal; workflow.void_invoice is replaced so that a
-- voided payment or a write-off is taken into account; posting_sources gains two rows and two allowed kinds.

grant create on schema private, public, workflow, ledger to nl_workflow;

-- ── 1. payments can be voided (never deleted); a voided payment's allocations stop counting ─────────────────────────────
alter table public.payments
  add column voided_at timestamptz,
  add column void_reason text check (void_reason is null or char_length(btrim(void_reason)) between 5 and 500),
  add column void_entry_id uuid,
  add constraint payments_void_all_or_none check ((voided_at is null) = (void_reason is null) and (voided_at is null) = (void_entry_id is null));

create view public.live_payment_allocations with (security_invoker = true) as
  select a.* from public.payment_allocations a
  join public.payments p on p.corporation_id = a.corporation_id and p.id = a.payment_id
  where p.voided_at is null;
grant select on public.live_payment_allocations to authenticated, nl_workflow;

-- the generic freeze on a recorded payment allows exactly one more move: the void columns, once
create function private.freeze_payment_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.entry_id is not null then raise exception 'A recorded transaction cannot be deleted.' using errcode = '42501'; end if;
    return old;
  end if;
  if old.entry_id is not null
     and (to_jsonb(new) - 'updated_at' - 'updated_by' - 'voided_at' - 'void_reason' - 'void_entry_id')
         is distinct from (to_jsonb(old) - 'updated_at' - 'updated_by' - 'voided_at' - 'void_reason' - 'void_entry_id') then
    raise exception 'A recorded transaction cannot be changed.' using errcode = '42501';
  end if;
  if old.voided_at is not null
     and (new.voided_at, new.void_reason, new.void_entry_id) is distinct from (old.voided_at, old.void_reason, old.void_entry_id) then
    raise exception 'A voided payment cannot be changed.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.freeze_payment_row() to postgres;
drop trigger payments_y_freeze on public.payments;
create trigger payments_y_freeze before update or delete on public.payments for each row execute function private.freeze_payment_row();

-- ── 2. write-offs and refunds (workflow-only tables, each row is a posting source) ────────────────────────────────────
create table public.invoice_write_offs (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  invoice_id        uuid not null,
  amount            numeric(19,2) not null check (amount > 0),
  written_off_on    date not null check (written_off_on between date '2000-01-01' and date '2100-12-31'),
  reason            text not null check (char_length(btrim(reason)) between 5 and 500),
  review_status     text not null default 'review_required' check (review_status in ('review_required', 'reviewed')),
  reviewed_by       uuid references auth.users (id) on delete set null,
  reviewed_at       timestamptz,
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, invoice_id) references public.invoices (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id),
  check ((review_status = 'reviewed') = (reviewed_at is not null))
);
create index invoice_write_offs_invoice_idx on public.invoice_write_offs (corporation_id, invoice_id);

create table public.refunds (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  payment_id        uuid,
  credit_note_id    uuid,
  client_id         uuid not null,
  bank_account_id   uuid not null,
  refund_date       date not null check (refund_date between date '2000-01-01' and date '2100-12-31'),
  amount            numeric(19,2) not null check (amount > 0),
  method            text not null check (method in ('etransfer', 'cheque', 'cash', 'card', 'direct_deposit', 'other')),
  reference         text check (reference is null or char_length(reference) <= 100),
  notes             text check (notes is null or char_length(notes) <= 500),
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, payment_id) references public.payments (corporation_id, id),
  foreign key (corporation_id, credit_note_id) references public.credit_notes (corporation_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id),
  check (num_nonnulls(payment_id, credit_note_id) = 1)
);
create index refunds_payment_idx on public.refunds (corporation_id, payment_id) where payment_id is not null;
create index refunds_credit_note_idx on public.refunds (corporation_id, credit_note_id) where credit_note_id is not null;

-- a write-off row never changes except its review step
create function private.write_offs_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A write-off cannot be deleted. Post an adjusting entry instead.' using errcode = '42501';
  end if;
  if (to_jsonb(new) - 'review_status' - 'reviewed_by' - 'reviewed_at' - 'entry_id' - 'created_by' - 'created_at')
       is distinct from (to_jsonb(old) - 'review_status' - 'reviewed_by' - 'reviewed_at' - 'entry_id' - 'created_by' - 'created_at')
     or (old.entry_id is not null and new.entry_id is distinct from old.entry_id)
     or (old.review_status = 'reviewed' and new.review_status <> 'reviewed') then
    raise exception 'A write-off cannot be edited.' using errcode = '42501';
  end if;
  return new;
end $$;
create function private.refunds_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'A refund cannot be deleted.' using errcode = '42501'; end if;
  if (to_jsonb(new) - 'entry_id') is distinct from (to_jsonb(old) - 'entry_id') or old.entry_id is not null then
    raise exception 'A refund cannot be edited.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.write_offs_freeze(), private.refunds_freeze() to postgres;

do $$
declare t record;
begin
  for t in select * from (values ('invoice_write_offs', 'invoice_write_off'), ('refunds', 'refund')) v(tbl, entity)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_x_workflow_only before insert or update or delete on public.%1$s for each row execute function private.guard_workflow_only()', t.tbl);
    execute format('create trigger %1$s_c_stamp before insert or update on public.%1$s for each row execute function private.stamp_actor()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('alter table public.%I force row level security', t.tbl);
    execute format('grant select on public.%I to authenticated', t.tbl);
    execute format('grant select, insert, update, delete on public.%I to nl_workflow', t.tbl);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (corporation_id = any (((select private.corporations_with(''invoice.read'')))::uuid[]))', t.tbl);
    execute format('create policy %1$s_workflow on public.%1$I for all to nl_workflow using (true) with check (true)', t.tbl);
  end loop;
end $$;
create trigger invoice_write_offs_e_freeze before update or delete on public.invoice_write_offs for each row execute function private.write_offs_freeze();
create trigger refunds_e_freeze before update or delete on public.refunds for each row execute function private.refunds_freeze();
create trigger invoice_write_offs_g_period before insert or update on public.invoice_write_offs
  for each row execute function private.guard_period_locked('written_off_on', 'written_off_on', 'amount', 'invoice_id');
create trigger refunds_g_period before insert or update on public.refunds
  for each row execute function private.guard_period_locked('refund_date', 'refund_date', 'amount', 'bank_account_id', 'payment_id', 'credit_note_id');
insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.invoice_write_offs', 'workflow_only', 'written_off_on'), ('public.refunds', 'workflow_only', 'refund_date');

-- ── 3. the sub-ledger terms: live allocations, write-offs, refunds ────────────────────────────────────────────────────
set role nl_workflow;
create or replace function private.invoice_balance(p_corporation uuid, p_invoice uuid) returns numeric
language sql set search_path = '' as $$
  select i.total - coalesce((select sum(a.amount) from public.live_payment_allocations a where a.corporation_id = i.corporation_id and a.invoice_id = i.id), 0)
                 - coalesce((select sum(a.amount) from public.credit_note_applications a where a.corporation_id = i.corporation_id and a.invoice_id = i.id), 0)
                 - coalesce((select sum(w.amount) from public.invoice_write_offs w where w.corporation_id = i.corporation_id and w.invoice_id = i.id), 0)
  from public.invoices i where i.corporation_id = p_corporation and i.id = p_invoice
$$;
reset role;

create or replace view public.invoice_balances with (security_invoker = true) as
  select i.corporation_id, i.id as invoice_id, i.status, i.total,
         coalesce(p.paid, 0)::numeric(19,2) as paid,
         coalesce(c.credited, 0)::numeric(19,2) as credited,
         case when i.status = 'issued' then (i.total - coalesce(p.paid, 0) - coalesce(c.credited, 0) - coalesce(w.written_off, 0)) else 0 end::numeric(19,2) as balance,
         case when i.status = 'draft' then 'draft'
              when i.status = 'void' then 'void'
              when i.total - coalesce(p.paid, 0) - coalesce(c.credited, 0) - coalesce(w.written_off, 0) = 0
                   then (case when coalesce(w.written_off, 0) > 0 then 'written_off' else 'paid' end)
              when (now() at time zone co.timezone)::date > i.due_date then 'overdue'
              when coalesce(p.paid, 0) + coalesce(c.credited, 0) + coalesce(w.written_off, 0) > 0 then 'partially_paid'
              else 'unpaid' end as derived_status,
         coalesce(w.written_off, 0)::numeric(19,2) as written_off
  from public.invoices i
  join public.corporations co on co.id = i.corporation_id
  left join (select corporation_id, invoice_id, sum(amount) as paid from public.live_payment_allocations group by 1, 2) p
         on p.corporation_id = i.corporation_id and p.invoice_id = i.id
  left join (select corporation_id, invoice_id, sum(amount) as credited from public.credit_note_applications group by 1, 2) c
         on c.corporation_id = i.corporation_id and c.invoice_id = i.id
  left join (select corporation_id, invoice_id, sum(amount) as written_off from public.invoice_write_offs group by 1, 2) w
         on w.corporation_id = i.corporation_id and w.invoice_id = i.id;

create or replace view public.payment_unapplied with (security_invoker = true) as
  select p.corporation_id, p.id as payment_id, p.amount,
         case when p.voided_at is not null then 0
              else (p.amount - coalesce((select sum(a.amount) from public.payment_allocations a where a.corporation_id = p.corporation_id and a.payment_id = p.id), 0)
                             - coalesce((select sum(r.amount) from public.refunds r where r.corporation_id = p.corporation_id and r.payment_id = p.id), 0))
         end::numeric(19,2) as unapplied
  from public.payments p;
create or replace view public.credit_note_unapplied with (security_invoker = true) as
  select c.corporation_id, c.id as credit_note_id, c.total,
         case when c.status = 'issued' then (c.total - coalesce((select sum(a.amount) from public.credit_note_applications a
                where a.corporation_id = c.corporation_id and a.credit_note_id = c.id), 0)
                - coalesce((select sum(r.amount) from public.refunds r where r.corporation_id = c.corporation_id and r.credit_note_id = c.id), 0))
              else 0 end::numeric(19,2) as unapplied
  from public.credit_notes c;
grant select on public.invoice_balances, public.payment_unapplied, public.credit_note_unapplied to authenticated, nl_workflow;

-- ── 4. verifiers (control totals re-checked against the stored rows) ──────────────────────────────────────────────────
set role nl_workflow;
create or replace function ledger.verify_payment(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_p public.payments; v_bank uuid; v_alloc numeric; v_dr_bank numeric; v_cr_ar numeric; v_cr_un numeric; v_other integer;
begin
  select * into v_p from public.payments p where p.corporation_id = p_corporation and p.id = p_source_id;
  if not found then raise exception 'source payment not found in this corporation' using errcode = '22023'; end if;
  if p_event = 'void' then
    if p_kind <> 'reversal' or p_entry_date < v_p.payment_date then
      raise exception 'a payment void is a reversal dated on or after the payment' using errcode = '22023';
    end if;
    return;   -- the lines are the exact mirror of the receipt entry, enforced by post_entry
  end if;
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

create or replace function ledger.verify_payment_allocation(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_a public.payment_allocations; v_dr numeric; v_cr numeric; v_other integer;
begin
  select * into v_a from public.payment_allocations a where a.corporation_id = p_corporation and a.id = p_source_id and not a.at_receipt;
  if not found then raise exception 'source allocation not found in this corporation' using errcode = '22023'; end if;
  if p_event = 'void' then
    if p_kind <> 'reversal' or p_entry_date < v_a.allocated_on then
      raise exception 'an allocation void is a reversal dated on or after the allocation' using errcode = '22023';
    end if;
    return;
  end if;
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

reset role;

create function ledger.verify_invoice_write_off(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_w public.invoice_write_offs; v_dr numeric; v_cr numeric; v_other integer;
begin
  select * into v_w from public.invoice_write_offs w where w.corporation_id = p_corporation and w.id = p_source_id;
  if not found then raise exception 'source write-off not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'write_off' or p_kind <> 'standard' or p_entry_date is distinct from v_w.written_off_on then
    raise exception 'the entry date must equal the write-off date' using errcode = '22023';
  end if;
  select coalesce(sum(x.debit) filter (where a.system_key = 'bad_debt'), 0), coalesce(sum(x.credit) filter (where a.system_key = 'ar'), 0),
         count(*) filter (where coalesce(a.system_key, '') not in ('bad_debt', 'ar'))
    into v_dr, v_cr, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> v_w.amount or v_cr <> v_w.amount or v_other <> 0 then
    raise exception 'control total: the write-off entry does not match' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_refund(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare v_r public.refunds; v_bank uuid; v_dr numeric; v_cr_bank numeric; v_other integer; v_key text;
begin
  select * into v_r from public.refunds r where r.corporation_id = p_corporation and r.id = p_source_id;
  if not found then raise exception 'source refund not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'refund' or p_kind <> 'standard' or p_entry_date is distinct from v_r.refund_date then
    raise exception 'the entry date must equal the refund date' using errcode = '22023';
  end if;
  v_key := case when v_r.payment_id is not null then 'unapplied_receipts' else 'customer_credits' end;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = v_r.bank_account_id;
  select coalesce(sum(x.debit) filter (where a.system_key = v_key), 0), coalesce(sum(x.credit) filter (where x.account_id = v_bank), 0),
         count(*) filter (where not (x.account_id = v_bank or coalesce(a.system_key, '') = v_key))
    into v_dr, v_cr_bank, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> v_r.amount or v_cr_bank <> v_r.amount or v_other <> 0 then
    raise exception 'control total: the refund entry does not match' using errcode = 'NL013';
  end if;
end $$;

update ledger.posting_sources set allowed_kinds = array['standard', 'reversal'] where source_type in ('payment', 'payment_allocation');
insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('invoice_write_off', 'Write-off of an invoice balance (R5)', 'ledger.verify_invoice_write_off(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('refund', 'Refund of an unapplied receipt or credit (R3r, R4r)', 'ledger.verify_refund(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true);

-- ── 5. workflows ─────────────────────────────────────────────────────────────────────────────────────────────────────
set role nl_workflow;
-- void_invoice: the same rule as before, but a voided payment no longer blocks it and a write-off does.
create or replace function workflow.void_invoice(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid, p_void_date date, p_reason text)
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
  if exists (select 1 from public.live_payment_allocations a where a.corporation_id = p_corporation_id and a.invoice_id = p_invoice_id)
     or exists (select 1 from public.invoice_write_offs w where w.corporation_id = p_corporation_id and w.invoice_id = p_invoice_id)
     or exists (select 1 from public.credit_notes c where c.corporation_id = p_corporation_id and c.invoice_id = p_invoice_id and c.status = 'issued') then
    raise exception 'This invoice has payments, a write-off or credit notes. Issue a credit note instead of voiding it.' using errcode = '22023';
  end if;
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

reset role;

-- Void a payment: reverse the receipt entry and every later allocation entry in one transaction. Refused while a refund
-- exists against it (the money has already left the bank again). The receipt, the allocations and the refund history stay.
create function workflow.void_payment(p_actor_user_id uuid, p_corporation_id uuid, p_payment_id uuid, p_void_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_p public.payments; v_entry uuid; v_a record; v_lp record; v_latest date;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  select * into v_p from public.payments p where p.corporation_id = p_corporation_id and p.id = p_payment_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_p.voided_at is not null then return v_p.void_entry_id; end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'Give a reason of at least 5 characters.' using errcode = '22023'; end if;
  if exists (select 1 from public.refunds r where r.corporation_id = p_corporation_id and r.payment_id = p_payment_id) then
    raise exception 'Part of this payment was refunded, so it cannot be voided.' using errcode = '22023';
  end if;
  select greatest(v_p.payment_date, coalesce(max(a.allocated_on), v_p.payment_date)) into v_latest
    from public.payment_allocations a where a.corporation_id = p_corporation_id and a.payment_id = p_payment_id;
  if p_void_date is null or p_void_date < v_latest then
    raise exception 'The void date cannot be before the payment or its latest allocation (%).', v_latest using errcode = '22023';
  end if;
  -- every entry being reversed must sit in an open period (as for an invoice void)
  for v_a in select d from (select v_p.payment_date as d union select a.allocated_on from public.payment_allocations a
                              where a.corporation_id = p_corporation_id and a.payment_id = p_payment_id and not a.at_receipt) x loop
    select lp.problem into v_lp from ledger.lock_period_for_posting(p_corporation_id, v_a.d) lp;
    if v_lp.problem <> 'none' then perform ledger.raise_period_problem(v_lp.problem, v_a.d); end if;
  end loop;
  for v_a in select a.id, a.entry_id from public.payment_allocations a
              where a.corporation_id = p_corporation_id and a.payment_id = p_payment_id and not a.at_receipt order by a.id loop
    perform ledger.post_entry(p_corporation_id, p_void_date, 'reversal', 'payment_allocation', v_a.id, 'void',
      p_corporation_id::text || ':payment_allocation:' || v_a.id::text || ':void', ledger.reversal_lines(p_corporation_id, v_a.entry_id),
      'Void payment allocation', 'R3', 1, v_a.entry_id);
  end loop;
  v_entry := ledger.post_entry(p_corporation_id, p_void_date, 'reversal', 'payment', p_payment_id, 'void',
    p_corporation_id::text || ':payment:' || p_payment_id::text || ':void', ledger.reversal_lines(p_corporation_id, v_p.entry_id),
    'Void payment', 'R3', 1, v_p.entry_id);
  update public.payments set voided_at = pg_catalog.now(), void_reason = btrim(p_reason), void_entry_id = v_entry
   where corporation_id = p_corporation_id and id = p_payment_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payment.voided', 'payment', p_payment_id::text, null,
    pg_catalog.jsonb_build_object('reason', btrim(p_reason), 'entry_id', v_entry));
  return v_entry;
end $$;

-- Write off (part of) an invoice balance as a bad debt (R5). Always flagged review_required; no GST/HST adjustment is computed.
create function workflow.write_off_invoice(p_actor_user_id uuid, p_corporation_id uuid, p_invoice_id uuid, p_amount numeric, p_date date,
  p_reason text, p_client_request_id uuid, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_inv public.invoices; v_id uuid; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  select w.id into v_id from public.invoice_write_offs w where w.corporation_id = p_corporation_id and w.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'Enter an amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'Give a reason of at least 5 characters.' using errcode = '22023'; end if;
  select * into v_inv from public.invoices i where i.corporation_id = p_corporation_id and i.id = p_invoice_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_inv.status <> 'issued' then raise exception 'Only an issued invoice can be written off.' using errcode = '22023'; end if;
  if p_date is null or p_date < v_inv.issue_date then raise exception 'The write-off date cannot be before the invoice date.' using errcode = '22023'; end if;
  if p_amount > private.invoice_balance(p_corporation_id, p_invoice_id) then
    raise exception 'That is more than the balance of the invoice.' using errcode = '22023';
  end if;
  insert into public.invoice_write_offs (workspace_id, corporation_id, invoice_id, amount, written_off_on, reason, client_request_id)
  values (v_ws, p_corporation_id, p_invoice_id, p_amount, p_date, btrim(p_reason), p_client_request_id) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, p_date, 'standard', 'invoice_write_off', v_id, 'write_off',
    p_corporation_id::text || ':invoice_write_off:' || v_id::text || ':write_off', p_lines, 'Write off invoice ' || v_inv.invoice_number, 'R5', 1);
  update public.invoice_write_offs set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'invoice.written_off', 'invoice', p_invoice_id::text, null,
    pg_catalog.jsonb_build_object('amount', p_amount, 'entry_id', v_entry, 'reason', btrim(p_reason)));
  return v_id;
end $$;

create function workflow.review_write_off(p_actor_user_id uuid, p_corporation_id uuid, p_write_off_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.review') g;
  update public.invoice_write_offs set review_status = 'reviewed', reviewed_by = p_actor_user_id, reviewed_at = pg_catalog.now()
   where corporation_id = p_corporation_id and id = p_write_off_id and review_status = 'review_required';
  if not found and not exists (select 1 from public.invoice_write_offs w where w.corporation_id = p_corporation_id and w.id = p_write_off_id) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'invoice.write_off_reviewed', 'invoice_write_off', p_write_off_id::text);
end $$;

-- Refund (part of) an unapplied receipt or an unapplied credit note back to the client. Capped at the unapplied amount under a row lock.
-- payload: payment_id | credit_note_id, bank_account_id, refund_date, amount, method, reference, notes, client_request_id
create function workflow.refund_unapplied(p_actor_user_id uuid, p_corporation_id uuid, p_payload jsonb, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid; v_req uuid := (p_payload ->> 'client_request_id')::uuid; v_amount numeric := (p_payload ->> 'amount')::numeric;
  v_date date := (p_payload ->> 'refund_date')::date; v_bank uuid := (p_payload ->> 'bank_account_id')::uuid; v_type text;
  v_pay uuid := (p_payload ->> 'payment_id')::uuid; v_cn uuid := (p_payload ->> 'credit_note_id')::uuid;
  v_p public.payments; v_c public.credit_notes; v_client uuid; v_unapplied numeric; v_entry uuid; v_key text; v_floor date;
  v_allowed text[] := array['payment_id','credit_note_id','bank_account_id','refund_date','amount','method','reference','notes','client_request_id'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  select r.id into v_id from public.refunds r where r.corporation_id = p_corporation_id and r.client_request_id = v_req;
  if found then return v_id; end if;
  if num_nonnulls(v_pay, v_cn) <> 1 then raise exception 'Choose either a payment or a credit note to refund.' using errcode = '22023'; end if;
  if v_amount is null or v_amount <= 0 or v_amount <> pg_catalog.round(v_amount, 2) then
    raise exception 'Enter a refund amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  select b.account_type into v_type from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = v_bank and b.status = 'active';
  if not found then raise exception 'Choose an active bank account that the refund is paid from.' using errcode = '22023'; end if;
  if v_type in ('credit_card', 'line_of_credit') then
    raise exception 'A refund to a client cannot be paid from a credit card or line of credit.' using errcode = '22023';
  end if;
  if v_pay is not null then
    select * into v_p from public.payments p where p.corporation_id = p_corporation_id and p.id = v_pay for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_p.voided_at is not null then raise exception 'A voided payment cannot be refunded.' using errcode = '22023'; end if;
    v_client := v_p.client_id; v_floor := v_p.payment_date;
    select u.unapplied into v_unapplied from public.payment_unapplied u where u.corporation_id = p_corporation_id and u.payment_id = v_pay;
  else
    select * into v_c from public.credit_notes c where c.corporation_id = p_corporation_id and c.id = v_cn for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_c.status <> 'issued' then raise exception 'Only an issued credit note can be refunded.' using errcode = '22023'; end if;
    v_client := v_c.client_id; v_floor := v_c.issue_date;
    select u.unapplied into v_unapplied from public.credit_note_unapplied u where u.corporation_id = p_corporation_id and u.credit_note_id = v_cn;
  end if;
  if v_date is null or v_date < v_floor then raise exception 'The refund date cannot be before the document it refunds.' using errcode = '22023'; end if;
  if v_amount > v_unapplied then raise exception 'Only % is unapplied and can be refunded.', v_unapplied using errcode = '22023'; end if;
  perform private.ensure_record_account(p_corporation_id, 'bank', v_bank);
  begin
    insert into public.refunds (workspace_id, corporation_id, payment_id, credit_note_id, client_id, bank_account_id, refund_date, amount, method, reference, notes, client_request_id)
    values (v_ws, p_corporation_id, v_pay, v_cn, v_client, v_bank, v_date, v_amount, p_payload ->> 'method', p_payload ->> 'reference', p_payload ->> 'notes', v_req)
    returning id into v_id;
  exception when unique_violation then
    select r.id into v_id from public.refunds r where r.corporation_id = p_corporation_id and r.client_request_id = v_req;
    return v_id;
  end;
  v_entry := ledger.post_entry(p_corporation_id, v_date, 'standard', 'refund', v_id, 'refund',
    p_corporation_id::text || ':refund:' || v_id::text || ':refund', p_lines,
    case when v_pay is not null then 'Refund of unapplied receipt' else 'Refund of unapplied credit' end,
    case when v_pay is not null then 'R3r' else 'R4r' end, 1);
  update public.refunds set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'refund.recorded', 'refund', v_id::text, null,
    pg_catalog.jsonb_build_object('amount', v_amount, 'entry_id', v_entry, 'payment_id', v_pay, 'credit_note_id', v_cn));
  return v_id;
end $$;

grant execute on function workflow.void_payment(uuid, uuid, uuid, date, text), workflow.write_off_invoice(uuid, uuid, uuid, numeric, date, text, uuid, jsonb),
  workflow.review_write_off(uuid, uuid, uuid), workflow.refund_unapplied(uuid, uuid, jsonb, jsonb) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and ((n.nspname = 'workflow' and p.proname in ('void_payment', 'write_off_invoice', 'review_write_off', 'refund_unapplied'))
      or (n.nspname = 'ledger' and p.proname in ('verify_invoice_write_off', 'verify_refund')))
  loop execute format('alter function %s owner to nl_workflow', r.sig); end loop;
end $$;
revoke create on schema private, public, workflow, ledger from nl_workflow;
