-- Phase 4 / 5: expenses (R6, R7, R8b), unpaid bills and their payments (R6b), capital assets, other income (R17),
-- transfers (R16), shareholder-loan quick actions (R8, R9, R9b) and the shareholder-loan statement.
-- Design: ACCOUNTING-MODEL §3 and §3.2; DECISIONS D-84 onward. Amounts of the business-use split are computed once in
-- packages/domain and stored; the SQL below builds the lines from them and re-checks the identities (control totals).

grant create on schema private, public, workflow, ledger to nl_workflow;

-- ── expenses ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.expenses (
  id                        uuid primary key default gen_random_uuid(),
  workspace_id              uuid not null,
  corporation_id            uuid not null,
  supplier_id               uuid,
  supplier_reference        text check (supplier_reference is null or char_length(supplier_reference) <= 100),
  expense_date              date not null check (expense_date between date '2000-01-01' and date '2100-12-31'),
  description               text not null check (char_length(btrim(description)) between 1 and 500),
  category_id               uuid not null,
  amount_before_tax         numeric(19,2) not null check (amount_before_tax >= 0),
  tax_amount                numeric(19,2) not null default 0 check (tax_amount >= 0),
  total_amount              numeric(19,2) not null check (total_amount > 0),
  tax_code                  text not null default 'none' check (tax_code in ('gst_hst', 'zero_rated', 'exempt', 'none')),
  itc_eligible_percentage   numeric(7,4) not null default 100 check (itc_eligible_percentage between 0 and 100),
  business_use_percentage   numeric(7,4) not null default 100 check (business_use_percentage between 0 and 100),
  deductible_percentage     numeric(7,4) not null default 100 check (deductible_percentage between 0 and 100),   -- a reporting label only
  classification            text not null default 'operating' check (classification in ('operating', 'capital')),
  personal_share_treatment  text not null default 'charge_shareholder' check (personal_share_treatment in ('charge_shareholder', 'corporation_bears_review')),
  -- the split, computed by packages/domain (largest remainder) and re-checked by the posting verifier
  expense_amount            numeric(19,2) not null default 0 check (expense_amount >= 0),
  itc_amount                numeric(19,2) not null default 0 check (itc_amount >= 0),
  personal_amount           numeric(19,2) not null default 0 check (personal_amount >= 0),
  paid_by_type              text not null check (paid_by_type in ('bank_account', 'shareholder', 'unpaid')),
  paid_by_bank_account_id   uuid,
  paid_by_shareholder_id    uuid,
  charged_shareholder_id    uuid,
  payment_date              date,
  review_status             text not null default 'none' check (review_status in ('none', 'review_required', 'reviewed')),
  notes                     text check (notes is null or char_length(notes) <= 2000),
  client_id                 uuid,
  contract_id               uuid,
  status                    text not null default 'draft' check (status in ('draft', 'posted', 'void')),
  posted_entry_id           uuid,
  void_entry_id             uuid,
  void_reason               text check (void_reason is null or char_length(void_reason) between 5 and 500),
  client_request_id         uuid,
  row_version               bigint not null default 1,
  created_by                uuid references auth.users (id) on delete set null,
  updated_by                uuid references auth.users (id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, supplier_id) references public.suppliers (corporation_id, id),
  foreign key (corporation_id, category_id) references public.expense_categories (corporation_id, id),
  foreign key (corporation_id, paid_by_bank_account_id) references public.bank_accounts (corporation_id, id),
  foreign key (corporation_id, paid_by_shareholder_id) references public.shareholders (corporation_id, id),
  foreign key (corporation_id, charged_shareholder_id) references public.shareholders (corporation_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, contract_id) references public.contracts (corporation_id, id),
  unique (corporation_id, id),
  check (total_amount = amount_before_tax + tax_amount),
  check ((paid_by_type = 'bank_account') = (paid_by_bank_account_id is not null)),
  check ((paid_by_type = 'shareholder') = (paid_by_shareholder_id is not null)),
  check (expense_amount + itc_amount + personal_amount = total_amount),
  check (itc_amount <= tax_amount),
  check (tax_code = 'gst_hst' or tax_amount = 0)
);
create unique index expenses_client_request_idx on public.expenses (corporation_id, client_request_id) where client_request_id is not null;
create index expenses_list_idx on public.expenses (corporation_id, status, expense_date desc);
create index expenses_category_idx on public.expenses (corporation_id, category_id);

-- unpaid bills (A/P): each payment is its own posting source
create table public.expense_payments (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  expense_id        uuid not null,
  bank_account_id   uuid not null,
  payment_date      date not null check (payment_date between date '2000-01-01' and date '2100-12-31'),
  amount            numeric(19,2) not null check (amount > 0),
  reference         text check (reference is null or char_length(reference) <= 100),
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, expense_id) references public.expenses (corporation_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id)
);
create index expense_payments_expense_idx on public.expense_payments (corporation_id, expense_id);

-- the capital asset register (no amortization or CCA is calculated: spec 11.6)
create table public.capital_assets (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  source_expense_id uuid not null,
  description       text not null check (char_length(description) between 1 and 500),
  acquisition_date  date not null,
  cost              numeric(19,2) not null check (cost >= 0),
  tax_paid          numeric(19,2) not null check (tax_paid >= 0),
  supplier_id       uuid,
  suggested_cca_class text check (suggested_cca_class is null or char_length(suggested_cca_class) <= 20),
  disposal_date     date,
  disposal_proceeds numeric(19,2) check (disposal_proceeds is null or disposal_proceeds >= 0),
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, source_expense_id) references public.expenses (corporation_id, id),
  foreign key (corporation_id, supplier_id) references public.suppliers (corporation_id, id),
  unique (corporation_id, source_expense_id),
  check (disposal_date is null or disposal_date >= acquisition_date)
);

-- receipts: links to the existing document library (private bucket, signed access): several per expense
create table public.expense_documents (
  workspace_id   uuid not null,
  corporation_id uuid not null,
  expense_id     uuid not null,
  document_id    uuid not null,
  created_at     timestamptz not null default now(),
  primary key (corporation_id, expense_id, document_id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, expense_id) references public.expenses (corporation_id, id),
  foreign key (corporation_id, document_id) references public.documents (corporation_id, id) on delete cascade
);

-- ── other income, transfers, shareholder-loan quick actions (workflow-only) ───────────────────────────────────────────
create table public.other_income (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  corporation_id  uuid not null,
  received_date   date not null check (received_date between date '2000-01-01' and date '2100-12-31'),
  bank_account_id uuid not null,
  description     text not null check (char_length(btrim(description)) between 1 and 500),
  amount          numeric(19,2) not null check (amount > 0),         -- before tax
  tax_amount      numeric(19,2) not null default 0 check (tax_amount >= 0),
  entry_id        uuid,
  client_request_id uuid not null,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id), unique (corporation_id, client_request_id)
);
create table public.bank_transfers (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  corporation_id  uuid not null,
  transfer_date   date not null check (transfer_date between date '2000-01-01' and date '2100-12-31'),
  from_account_id uuid not null,
  to_account_id   uuid not null,
  amount          numeric(19,2) not null check (amount > 0),
  memo            text check (memo is null or char_length(memo) <= 200),
  entry_id        uuid,
  client_request_id uuid not null,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, from_account_id) references public.bank_accounts (corporation_id, id),
  foreign key (corporation_id, to_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id), unique (corporation_id, client_request_id),
  check (from_account_id <> to_account_id)
);
create table public.shareholder_loan_transactions (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  corporation_id  uuid not null,
  shareholder_id  uuid not null,
  action          text not null check (action in ('put_in', 'took_out', 'personal_spend')),
  transaction_date date not null check (transaction_date between date '2000-01-01' and date '2100-12-31'),
  bank_account_id uuid not null,
  amount          numeric(19,2) not null check (amount > 0),
  memo            text check (memo is null or char_length(memo) <= 200),
  entry_id        uuid,
  client_request_id uuid not null,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, shareholder_id) references public.shareholders (corporation_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id), unique (corporation_id, client_request_id)
);

-- ── guards ───────────────────────────────────────────────────────────────────────────────────────────────────────────
create function private.expenses_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'A posted expense cannot be deleted. Void it instead.' using errcode = '42501'; end if;
    return old;
  end if;
  new.row_version := old.row_version + 1;
  if old.status = 'draft' then return new; end if;
  -- posted: only the review status and notes may change, and the posted -> void move
  if (to_jsonb(new) - 'review_status' - 'notes' - 'status' - 'void_reason' - 'void_entry_id' - 'row_version' - 'updated_at' - 'updated_by')
     is distinct from
     (to_jsonb(old) - 'review_status' - 'notes' - 'status' - 'void_reason' - 'void_entry_id' - 'row_version' - 'updated_at' - 'updated_by')
     or old.status = 'void' or (new.status is distinct from old.status and not (old.status = 'posted' and new.status = 'void')) then
    raise exception 'A posted expense cannot be edited. Void it and enter a new one.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.expenses_freeze() to postgres;
do $$
declare t record;
begin
  for t in select * from (values ('expenses'), ('expense_payments'), ('capital_assets'), ('expense_documents'), ('other_income'),
      ('bank_transfers'), ('shareholder_loan_transactions')) v(tbl)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_x_workflow_only before insert or update or delete on public.%1$s for each row execute function private.guard_workflow_only()', t.tbl);
  end loop;
  for t in select * from (values ('expenses', 'expense'), ('expense_payments', 'expense_payment'), ('other_income', 'other_income'),
      ('bank_transfers', 'bank_transfer'), ('shareholder_loan_transactions', 'shareholder_loan_transaction')) v(tbl, entity)
  loop
    execute format('create trigger %1$s_c_stamp before insert or update on public.%1$s for each row execute function private.stamp_actor()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
  end loop;
end $$;
create trigger expenses_b_guard_tenant before update on public.expenses for each row execute function private.reject_tenant_column_change();
create trigger expenses_d_guard before insert or update on public.expenses
  for each row execute function private.guard_financial_transition('posted_entry_id', 'void_entry_id');
create trigger expenses_e_freeze before update or delete on public.expenses for each row execute function private.expenses_freeze();
create trigger expenses_g_period before insert or update on public.expenses
  for each row execute function private.guard_period_locked('expense_date', 'expense_date', 'total_amount', 'tax_amount', 'category_id', 'paid_by_type', 'status');
create trigger expenses_g_period_del before delete on public.expenses for each row execute function private.guard_period_locked('expense_date');
create trigger expense_payments_g_period before insert or update on public.expense_payments
  for each row execute function private.guard_period_locked('payment_date', 'payment_date', 'amount');
create trigger other_income_g_period before insert or update on public.other_income
  for each row execute function private.guard_period_locked('received_date', 'received_date', 'amount');
create trigger bank_transfers_g_period before insert or update on public.bank_transfers
  for each row execute function private.guard_period_locked('transfer_date', 'transfer_date', 'amount');
create trigger shareholder_loan_transactions_g_period before insert or update on public.shareholder_loan_transactions
  for each row execute function private.guard_period_locked('transaction_date', 'transaction_date', 'amount');

do $$
declare t record;
begin
  for t in select * from (values ('expenses', 'expense.read'), ('expense_payments', 'expense.read'), ('capital_assets', 'expense.read'),
      ('expense_documents', 'expense.read'), ('other_income', 'invoice.read'), ('bank_transfers', 'bank_account.read'),
      ('shareholder_loan_transactions', 'shareholder_loan.read')) v(tbl, cap)
  loop
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('alter table public.%I force row level security', t.tbl);
    execute format('grant select on public.%I to authenticated', t.tbl);
    execute format('grant select, insert, update, delete on public.%I to nl_workflow', t.tbl);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (corporation_id = any (((select private.corporations_with(%2$L)))::uuid[]))', t.tbl, t.cap);
    execute format('create policy %1$s_workflow on public.%1$I for all to nl_workflow using (true) with check (true)', t.tbl);
  end loop;
end $$;
insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.expenses', 'draftable', 'expense_date'), ('public.expense_payments', 'workflow_only', 'payment_date'),
  ('public.capital_assets', 'workflow_only', null), ('public.expense_documents', 'workflow_only', null),
  ('public.other_income', 'workflow_only', 'received_date'), ('public.bank_transfers', 'workflow_only', 'transfer_date'),
  ('public.shareholder_loan_transactions', 'workflow_only', 'transaction_date');
grant select on public.expense_categories to nl_workflow;

-- ── read models ─────────────────────────────────────────────────────────────────────────────────────────────────────
create view public.expense_balances with (security_invoker = true) as
  select e.corporation_id, e.id as expense_id, e.status, e.paid_by_type, e.total_amount,
         case when e.status = 'posted' and e.paid_by_type = 'unpaid'
              then e.total_amount - coalesce((select sum(p.amount) from public.expense_payments p where p.corporation_id = e.corporation_id and p.expense_id = e.id), 0)
              else 0 end::numeric(19,2) as unpaid_balance
  from public.expenses e;
grant select on public.expense_balances to authenticated;

-- A running statement per shareholder from the ledger itself (credit = the corporation owes the shareholder). The ledger RLS
-- policy decides who sees it (report.read: Owner, Admin, Bookkeeper, Accountant).
create view public.shareholder_loan_statement with (security_invoker = true) as
  select l.corporation_id, l.shareholder_id, e.entry_date, e.posted_at, e.id as entry_id, l.line_no, e.description, l.memo, e.source_type, e.source_id,
         e.source_event, l.debit, l.credit,
         sum(l.credit - l.debit) over (partition by l.corporation_id, l.shareholder_id
              order by e.entry_date, e.posted_at, e.id, l.line_no rows between unbounded preceding and current row) as balance_owed_to_shareholder
  from ledger.journal_lines l
  join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
  join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
  where l.shareholder_id is not null and a.system_key like 'shareholder\_loan:%';
grant select on public.shareholder_loan_statement to authenticated;
revoke create on schema private, public from nl_workflow;
grant select on public.expense_balances, public.invoice_balances, public.payment_unapplied, public.credit_note_unapplied to nl_workflow;

do $$
declare t text;
begin
  for t in select unnest(array['payments', 'payment_allocations', 'credit_note_applications', 'expense_payments', 'other_income',
      'bank_transfers', 'shareholder_loan_transactions'])
  loop
    execute format('create trigger %1$s_y_freeze before update or delete on public.%1$s for each row execute function private.freeze_posted_row()', t);
  end loop;
end $$;

-- ── read models for the API and screens (security_invoker: the caller's RLS decides) ────────────────────────────────────
create view public.invoice_overview with (security_invoker = true) as
  select i.corporation_id, i.id, i.client_id, c.name as client_name, i.contract_id, i.invoice_number, i.status, b.derived_status,
         i.issue_date, i.due_date, i.service_period_start, i.service_period_end, i.payment_terms_days, i.place_of_supply_province,
         i.subtotal::text as subtotal, i.tax_total::text as tax_total, i.total::text as total, b.paid::text as paid, b.credited::text as credited,
         b.balance::text as balance, i.notes, i.sent_at, i.issued_at, i.voided_at, i.void_reason, i.row_version, i.created_at, i.updated_at
  from public.invoices i join public.clients c on c.corporation_id = i.corporation_id and c.id = i.client_id
  join public.invoice_balances b on b.corporation_id = i.corporation_id and b.invoice_id = i.id;
create view public.expense_overview with (security_invoker = true) as
  select e.corporation_id, e.id, e.expense_date, e.description, e.supplier_id, s.name as supplier_name, e.category_id, k.name as category_name,
         e.amount_before_tax::text as amount_before_tax, e.tax_amount::text as tax_amount, e.total_amount::text as total_amount, e.tax_code,
         e.itc_eligible_percentage::text as itc_eligible_percentage, e.business_use_percentage::text as business_use_percentage,
         e.deductible_percentage::text as deductible_percentage, e.classification, e.personal_share_treatment, e.expense_amount::text as expense_amount,
         e.itc_amount::text as itc_amount, e.personal_amount::text as personal_amount, e.paid_by_type, e.paid_by_bank_account_id,
         e.paid_by_shareholder_id, e.charged_shareholder_id, e.review_status, e.status, e.notes, b.unpaid_balance::text as unpaid_balance,
         (select count(*) from public.expense_documents d where d.corporation_id = e.corporation_id and d.expense_id = e.id)::int as receipt_count,
         e.row_version, e.created_at
  from public.expenses e join public.expense_categories k on k.corporation_id = e.corporation_id and k.id = e.category_id
  left join public.suppliers s on s.corporation_id = e.corporation_id and s.id = e.supplier_id
  join public.expense_balances b on b.corporation_id = e.corporation_id and b.expense_id = e.id;
create view public.chart_of_accounts with (security_invoker = true) as
  select a.corporation_id, a.id, a.code, a.name, a.account_type, a.is_contra, a.normal_side, a.gifi_code, a.is_system, a.system_key, a.allow_manual_posting, a.is_active
  from ledger.accounts a;
-- book balance per bank/card account and per shareholder, straight from the ledger (credit-normal for cards and the loan)
create view public.record_balances with (security_invoker = true) as
  select a.corporation_id, 'bank_account'::text as kind, b.id as record_id, b.name,
         coalesce(sum(l.debit - l.credit), 0)::text as balance_debit_positive
  from public.bank_accounts b join ledger.accounts a on a.corporation_id = b.corporation_id and a.id = b.ledger_account_id
  left join ledger.journal_lines l on l.corporation_id = a.corporation_id and l.account_id = a.id group by a.corporation_id, b.id, b.name
  union all
  select a.corporation_id, 'shareholder', s.id, s.name, coalesce(sum(l.debit - l.credit), 0)::text
  from public.shareholders s join ledger.accounts a on a.corporation_id = s.corporation_id and a.id = s.ledger_account_id
  left join ledger.journal_lines l on l.corporation_id = a.corporation_id and l.account_id = a.id group by a.corporation_id, s.id, s.name;
grant select on public.invoice_overview, public.expense_overview, public.chart_of_accounts, public.record_balances to authenticated;
create view public.tax_rate_lookup with (security_invoker = true) as
  select 'gst_hst'::text as rule, jurisdiction as scope, rate as value, effective_from, effective_to, source_url, verification_status, notes from ref.gst_hst_rates
  union all
  select rule_type, 'CA', value, effective_from, effective_to, source_url, verification_status, notes from ref.expense_tax_rules
  union all
  select 'vehicle_' || region, 'CA', rate_first, effective_from, effective_to, source_url, verification_status, notes from ref.vehicle_rate_rules;
grant select on public.tax_rate_lookup to authenticated;
