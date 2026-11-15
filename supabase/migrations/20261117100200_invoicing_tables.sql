-- Phase 4 / 3: invoices, credit notes, payments (tables, guards, views). The workflow functions are in the next migration.
-- Design: ACCOUNTING-MODEL §3 (R1-R4), SCHEMA §5 invoicing; DECISIONS D-84 to D-92; Fable Review 15.
-- Every table here is written only by workflow.* functions (owner nl_workflow). authenticated reads through RLS (invoice.read).
-- No foreign-currency documents in this phase (D-91): every document is CAD.

grant create on schema private, public to nl_workflow;

-- ── invoices ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.invoices (
  id                       uuid primary key default gen_random_uuid(),
  workspace_id             uuid not null,
  corporation_id           uuid not null,
  client_id                uuid not null,
  contract_id              uuid,
  invoice_number           text check (invoice_number is null or char_length(invoice_number) between 1 and 40),
  status                   text not null default 'draft' check (status in ('draft', 'issued', 'void')),
  issue_date               date not null check (issue_date between date '2000-01-01' and date '2100-12-31'),
  due_date                 date not null,
  service_period_start     date,
  service_period_end       date,
  payment_terms_days       smallint not null default 30 check (payment_terms_days between 0 and 365),
  place_of_supply_province text check (place_of_supply_province in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  subtotal                 numeric(19,2) not null default 0 check (subtotal >= 0),
  tax_total                numeric(19,2) not null default 0 check (tax_total >= 0),
  total                    numeric(19,2) not null default 0 check (total >= 0),
  notes                    text check (notes is null or char_length(notes) <= 2000),
  issued_snapshot          jsonb,
  issue_entry_id           uuid,
  void_entry_id            uuid,
  issued_at                timestamptz,
  issued_by                uuid,
  sent_at                  timestamptz,
  voided_at                timestamptz,
  void_reason              text check (void_reason is null or char_length(void_reason) between 5 and 500),
  recurring_source_contract_id uuid,
  recurring_period_key     text check (recurring_period_key is null or char_length(recurring_period_key) <= 40),
  client_request_id        uuid,
  row_version              bigint not null default 1,
  created_by               uuid references auth.users (id) on delete set null,
  updated_by               uuid references auth.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, contract_id) references public.contracts (corporation_id, id),
  foreign key (corporation_id, recurring_source_contract_id) references public.contracts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, invoice_number),
  check (due_date >= issue_date),
  check (service_period_end is null or service_period_start is null or service_period_end >= service_period_start),
  check (total = subtotal + tax_total),
  check ((status = 'draft') = (invoice_number is null)),
  check ((status = 'draft') = (issued_at is null)),
  check ((status = 'void') = (voided_at is not null)),
  check (recurring_period_key is null or recurring_source_contract_id is not null)
);
create unique index invoices_client_request_idx on public.invoices (corporation_id, client_request_id) where client_request_id is not null;
create unique index invoices_recurring_idx on public.invoices (corporation_id, recurring_source_contract_id, recurring_period_key)
  where recurring_period_key is not null;
create index invoices_list_idx on public.invoices (corporation_id, status, issue_date desc);
create index invoices_client_idx on public.invoices (corporation_id, client_id, issue_date desc);

create table public.invoice_lines (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  corporation_id     uuid not null,
  invoice_id         uuid not null,
  line_no            integer not null check (line_no >= 1),
  description        text not null check (char_length(btrim(description)) between 1 and 500),
  quantity           numeric(12,4) not null check (quantity > 0),
  unit_price         numeric(19,2) not null check (unit_price >= 0),
  line_total         numeric(19,2) not null check (line_total >= 0),
  tax_code           text not null check (tax_code in ('gst_hst', 'zero_rated', 'exempt', 'none')),
  tax_rate           numeric(7,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  tax_amount         numeric(19,2) not null default 0 check (tax_amount >= 0),
  revenue_account_id uuid not null,
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, invoice_id) references public.invoices (corporation_id, id) on delete cascade,
  foreign key (corporation_id, revenue_account_id) references ledger.accounts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, invoice_id, line_no),
  check ((tax_code = 'gst_hst') or (tax_rate = 0 and tax_amount = 0))
);
create index invoice_lines_invoice_idx on public.invoice_lines (corporation_id, invoice_id, line_no);

-- time entries billed on a draft or issued invoice: unique per entry, so no entry can be billed twice
create table public.invoice_time_entries (
  workspace_id    uuid not null,
  corporation_id  uuid not null,
  time_entry_id   uuid not null,
  invoice_id      uuid not null,
  invoice_line_id uuid not null,
  primary key (corporation_id, time_entry_id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, time_entry_id) references public.time_entries (corporation_id, id),
  foreign key (corporation_id, invoice_id) references public.invoices (corporation_id, id),
  foreign key (corporation_id, invoice_line_id) references public.invoice_lines (corporation_id, id) on delete cascade
);
create index invoice_time_entries_invoice_idx on public.invoice_time_entries (corporation_id, invoice_id);

-- ── credit notes ─────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.credit_notes (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null,
  corporation_id      uuid not null,
  invoice_id          uuid not null,
  client_id           uuid not null,
  credit_note_number  text check (credit_note_number is null or char_length(credit_note_number) between 1 and 40),
  status              text not null default 'draft' check (status in ('draft', 'issued')),
  issue_date          date not null check (issue_date between date '2000-01-01' and date '2100-12-31'),
  reason              text not null check (char_length(btrim(reason)) between 1 and 500),
  subtotal            numeric(19,2) not null default 0 check (subtotal >= 0),
  tax_total           numeric(19,2) not null default 0 check (tax_total >= 0),
  total               numeric(19,2) not null default 0 check (total >= 0),
  issue_entry_id      uuid,
  issued_at           timestamptz,
  client_request_id   uuid,
  row_version         bigint not null default 1,
  created_by          uuid references auth.users (id) on delete set null,
  updated_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, invoice_id) references public.invoices (corporation_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, credit_note_number),
  check (total = subtotal + tax_total),
  check ((status = 'draft') = (credit_note_number is null)),
  check ((status = 'draft') = (issued_at is null))
);
create unique index credit_notes_client_request_idx on public.credit_notes (corporation_id, client_request_id) where client_request_id is not null;
create index credit_notes_invoice_idx on public.credit_notes (corporation_id, invoice_id);

create table public.credit_note_lines (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  corporation_id     uuid not null,
  credit_note_id     uuid not null,
  line_no            integer not null check (line_no >= 1),
  description        text not null check (char_length(btrim(description)) between 1 and 500),
  quantity           numeric(12,4) not null check (quantity > 0),
  unit_price         numeric(19,2) not null check (unit_price >= 0),
  line_total         numeric(19,2) not null check (line_total >= 0),
  tax_code           text not null check (tax_code in ('gst_hst', 'zero_rated', 'exempt', 'none')),
  tax_rate           numeric(7,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  tax_amount         numeric(19,2) not null default 0 check (tax_amount >= 0),
  revenue_account_id uuid not null,
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, credit_note_id) references public.credit_notes (corporation_id, id) on delete cascade,
  foreign key (corporation_id, revenue_account_id) references ledger.accounts (corporation_id, id),
  unique (corporation_id, credit_note_id, line_no),
  check ((tax_code = 'gst_hst') or (tax_rate = 0 and tax_amount = 0))
);

-- ── payments, allocations, credit applications (workflow-only; each allocation is its own posting source) ───────────────
create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  client_id         uuid not null,
  bank_account_id   uuid not null,
  payment_date      date not null check (payment_date between date '2000-01-01' and date '2100-12-31'),
  amount            numeric(19,2) not null check (amount > 0),
  method            text not null check (method in ('etransfer', 'cheque', 'cash', 'card', 'direct_deposit', 'other')),
  reference         text check (reference is null or char_length(reference) <= 100),
  notes             text check (notes is null or char_length(notes) <= 500),
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id)
);
create index payments_client_idx on public.payments (corporation_id, client_id, payment_date desc);

create table public.payment_allocations (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  payment_id        uuid not null,
  invoice_id        uuid not null,
  amount            numeric(19,2) not null check (amount > 0),
  allocated_on      date not null,
  at_receipt        boolean not null,        -- true: part of the receipt entry; false: a later allocation with its own entry
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, payment_id) references public.payments (corporation_id, id),
  foreign key (corporation_id, invoice_id) references public.invoices (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id)
);
create index payment_allocations_invoice_idx on public.payment_allocations (corporation_id, invoice_id);
create index payment_allocations_payment_idx on public.payment_allocations (corporation_id, payment_id);

create table public.credit_note_applications (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  credit_note_id    uuid not null,
  invoice_id        uuid not null,
  amount            numeric(19,2) not null check (amount > 0),
  applied_on        date not null,
  at_issue          boolean not null,
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, credit_note_id) references public.credit_notes (corporation_id, id),
  foreign key (corporation_id, invoice_id) references public.invoices (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id)
);
create index credit_note_applications_invoice_idx on public.credit_note_applications (corporation_id, invoice_id);
create index credit_note_applications_note_idx on public.credit_note_applications (corporation_id, credit_note_id);

-- ── guards ───────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Issued documents are frozen, even to nl_workflow, except the explicit moves below.
create function private.invoices_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'An issued invoice cannot be deleted. Void it instead.' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    new.row_version := old.row_version + 1;
    if old.status = 'draft' then
      return new;
    end if;
    -- issued: only sent_at, and the issued -> void move with its void columns
    if (to_jsonb(new) - 'sent_at' - 'status' - 'voided_at' - 'void_reason' - 'void_entry_id' - 'row_version' - 'updated_at' - 'updated_by')
       is distinct from
       (to_jsonb(old) - 'sent_at' - 'status' - 'voided_at' - 'void_reason' - 'void_entry_id' - 'row_version' - 'updated_at' - 'updated_by')
       or old.status = 'void'
       or (new.status is distinct from old.status and not (old.status = 'issued' and new.status = 'void')) then
      raise exception 'An issued invoice cannot be edited. Void it or issue a credit note.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create function private.credit_notes_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'An issued credit note cannot be deleted.' using errcode = '42501';
    end if;
    return old;
  end if;
  new.row_version := old.row_version + 1;
  if old.status <> 'draft' then
    raise exception 'An issued credit note cannot be edited.' using errcode = '42501';
  end if;
  return new;
end $$;
-- lines can change only while their parent is a draft; the parent column name is the first trigger argument
create function private.lines_require_draft_parent() returns trigger
language plpgsql set search_path = '' as $$
declare v_row jsonb := to_jsonb(coalesce(new, old)); v_status text;
begin
  if tg_argv[0] = 'invoice_id' then
    select i.status into v_status from public.invoices i where i.corporation_id = (v_row ->> 'corporation_id')::uuid and i.id = (v_row ->> 'invoice_id')::uuid;
  else
    select c.status into v_status from public.credit_notes c where c.corporation_id = (v_row ->> 'corporation_id')::uuid and c.id = (v_row ->> 'credit_note_id')::uuid;
  end if;
  if v_status is distinct from 'draft' then
    raise exception 'The lines of an issued document cannot be changed.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

grant execute on function private.invoices_freeze(), private.credit_notes_freeze(), private.lines_require_draft_parent() to postgres;
set role nl_definer;
grant execute on function private.set_workspace_from_corporation() to postgres;
reset role;

do $$
declare t record;
begin
  for t in select * from (values ('invoices'), ('invoice_lines'), ('invoice_time_entries'), ('credit_notes'), ('credit_note_lines'),
      ('payments'), ('payment_allocations'), ('credit_note_applications')) v(tbl)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_x_workflow_only before insert or update or delete on public.%1$s for each row execute function private.guard_workflow_only()', t.tbl);
  end loop;
  for t in select * from (values ('invoices', 'invoice'), ('credit_notes', 'credit_note'), ('payments', 'payment'),
      ('payment_allocations', 'payment_allocation'), ('credit_note_applications', 'credit_note_application')) v(tbl, entity)
  loop
    execute format('create trigger %1$s_c_stamp before insert or update on public.%1$s for each row execute function private.stamp_actor()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
  end loop;
end $$;
create trigger invoices_b_guard_tenant before update on public.invoices for each row execute function private.reject_tenant_column_change();
create trigger credit_notes_b_guard_tenant before update on public.credit_notes for each row execute function private.reject_tenant_column_change();
create trigger invoices_d_guard before insert or update on public.invoices
  for each row execute function private.guard_financial_transition('invoice_number', 'issued_at');
create trigger credit_notes_d_guard before insert or update on public.credit_notes
  for each row execute function private.guard_financial_transition('credit_note_number', 'issued_at');
create trigger invoices_e_freeze before update or delete on public.invoices for each row execute function private.invoices_freeze();
create trigger credit_notes_e_freeze before update or delete on public.credit_notes for each row execute function private.credit_notes_freeze();
create trigger invoice_lines_f_draft before insert or update or delete on public.invoice_lines
  for each row execute function private.lines_require_draft_parent('invoice_id');
create trigger credit_note_lines_f_draft before insert or update or delete on public.credit_note_lines
  for each row execute function private.lines_require_draft_parent('credit_note_id');
-- period guards: the governing date is the issue date / payment date (D-79: registered in ref.table_classes)
create trigger invoices_g_period before insert or update on public.invoices
  for each row execute function private.guard_period_locked('issue_date', 'issue_date', 'subtotal', 'tax_total', 'total', 'client_id');
create trigger invoices_g_period_del before delete on public.invoices
  for each row execute function private.guard_period_locked('issue_date');
create trigger credit_notes_g_period before insert or update on public.credit_notes
  for each row execute function private.guard_period_locked('issue_date', 'issue_date', 'subtotal', 'tax_total', 'total', 'invoice_id');
create trigger credit_notes_g_period_del before delete on public.credit_notes
  for each row execute function private.guard_period_locked('issue_date');
create trigger payments_g_period before insert or update on public.payments
  for each row execute function private.guard_period_locked('payment_date', 'payment_date', 'amount', 'bank_account_id', 'client_id');

-- ── privileges, RLS ──────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  for t in select unnest(array['invoices', 'invoice_lines', 'invoice_time_entries', 'credit_notes', 'credit_note_lines',
      'payments', 'payment_allocations', 'credit_note_applications'])
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to nl_workflow', t);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (corporation_id = any (((select private.corporations_with(''invoice.read'')))::uuid[]))', t);
    execute format('create policy %1$s_workflow on public.%1$I for all to nl_workflow using (true) with check (true)', t);
  end loop;
end $$;
insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.invoices', 'draftable', 'issue_date'), ('public.credit_notes', 'draftable', 'issue_date'),
  ('public.payments', 'workflow_only', 'payment_date'),
  ('public.invoice_lines', 'workflow_only', null), ('public.invoice_time_entries', 'workflow_only', null),
  ('public.credit_note_lines', 'workflow_only', null), ('public.payment_allocations', 'workflow_only', null),
  ('public.credit_note_applications', 'workflow_only', null);

-- ── the sub-ledger view: balances and derived status (security_invoker; reconciled to the ledger by a test) ─────────────
create view public.invoice_balances with (security_invoker = true) as
  select i.corporation_id, i.id as invoice_id, i.status, i.total,
         coalesce(p.paid, 0)::numeric(19,2) as paid,
         coalesce(c.credited, 0)::numeric(19,2) as credited,
         case when i.status = 'issued' then (i.total - coalesce(p.paid, 0) - coalesce(c.credited, 0)) else 0 end::numeric(19,2) as balance,
         case when i.status = 'draft' then 'draft'
              when i.status = 'void' then 'void'
              when i.total - coalesce(p.paid, 0) - coalesce(c.credited, 0) = 0 then 'paid'
              when (now() at time zone co.timezone)::date > i.due_date then 'overdue'
              when coalesce(p.paid, 0) + coalesce(c.credited, 0) > 0 then 'partially_paid'
              else 'unpaid' end as derived_status
  from public.invoices i
  join public.corporations co on co.id = i.corporation_id
  left join (select corporation_id, invoice_id, sum(amount) as paid from public.payment_allocations group by 1, 2) p
         on p.corporation_id = i.corporation_id and p.invoice_id = i.id
  left join (select corporation_id, invoice_id, sum(amount) as credited from public.credit_note_applications group by 1, 2) c
         on c.corporation_id = i.corporation_id and c.invoice_id = i.id;
grant select on public.invoice_balances to authenticated;

-- unapplied part of each payment and of each credit note
create view public.payment_unapplied with (security_invoker = true) as
  select p.corporation_id, p.id as payment_id, p.amount,
         (p.amount - coalesce((select sum(a.amount) from public.payment_allocations a
                               where a.corporation_id = p.corporation_id and a.payment_id = p.id), 0))::numeric(19,2) as unapplied
  from public.payments p;
create view public.credit_note_unapplied with (security_invoker = true) as
  select c.corporation_id, c.id as credit_note_id, c.total,
         case when c.status = 'issued' then (c.total - coalesce((select sum(a.amount) from public.credit_note_applications a
                where a.corporation_id = c.corporation_id and a.credit_note_id = c.id), 0)) else 0 end::numeric(19,2) as unapplied
  from public.credit_notes c;
grant select on public.payment_unapplied, public.credit_note_unapplied to authenticated;

revoke create on schema private, public from nl_workflow;
