-- Phase 4 / 1: foundation for the financial workflows.
-- Design: docs/financial-model/ACCOUNTING-MODEL.md §2, §3, §5; DECISIONS D-84 onward; Fable Review 15.
--
--  * nl_workflow (the owner of every workflow.* function) gets the access it needs to the Phase 3 tables (policies and column
--    grants; nothing for authenticated changes).
--  * Per-record ledger accounts (bank:<id>, card:<id>, shareholder_loan:<id>) are created by private.ensure_record_account in
--    the same transaction as the first posting that needs them (D-81). Codes come from a free-code scan under an advisory lock.
--  * number_sequences: one row per corporation and kind, locked by the issuing workflow, so a number exists only if its
--    document does (gapless) and two issues at once get different numbers.
--  * Reference tables for rates and rules (effective-dated, with a source and a verification status). The rows are seeded by the
--    next migration, labelled with what was and was not verified.
--  * Expense categories (customisable, each mapped to an expense account); supplier defaults.
--  * Chart-of-accounts changes through workflow functions only.

grant create on schema private, public, workflow, ledger to nl_workflow;
grant create on schema private, public to nl_definer;

-- ── 1. the actor of a workflow write is attributed, not just the Data API user ───────────────────────────────────────
set role nl_workflow;
grant execute on function private.current_actor() to nl_definer;
reset role;

create or replace function private.stamp_actor() returns trigger
language plpgsql set search_path = '' as $$
declare v_uid uuid := coalesce(private.current_user_id(), nullif(pg_catalog.current_setting('app.actor_id', true), '')::uuid);
begin
  if tg_op = 'INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object('created_by', v_uid, 'updated_by', v_uid, 'updated_at', now()));
  else
    new := jsonb_populate_record(new, jsonb_build_object(
      'created_by', to_jsonb(old) -> 'created_by',
      'created_at', to_jsonb(old) -> 'created_at',
      'updated_by', coalesce(to_jsonb(v_uid), to_jsonb(new) -> 'updated_by'),
      'updated_at', now()));
  end if;
  return new;
end $$;

set role nl_definer;
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_entity text := tg_argv[0];
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_uid uuid := private.current_actor();
  v_before jsonb;
  v_after jsonb;
  v_changed text[];
begin
  if tg_op = 'INSERT' then
    v_after := private.audit_slim(to_jsonb(new));
  elsif tg_op = 'DELETE' then
    v_before := private.audit_slim(to_jsonb(old));
  else
    select coalesce(array_agg(k), '{}') into v_changed
    from jsonb_object_keys(private.audit_slim(to_jsonb(new))) k
    where private.audit_slim(to_jsonb(new)) -> k is distinct from private.audit_slim(to_jsonb(old)) -> k;
    if cardinality(v_changed) = 0 then
      return null;
    end if;
    select jsonb_object_agg(k, private.audit_slim(to_jsonb(old)) -> k),
           jsonb_object_agg(k, private.audit_slim(to_jsonb(new)) -> k)
      into v_before, v_after from unnest(v_changed) k;
  end if;
  perform audit.write(
    v_uid, case when v_uid is null then 'system' else 'user' end,
    (v_row ->> 'workspace_id')::uuid, (v_row ->> 'corporation_id')::uuid,
    v_entity || '.' || case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    v_entity, v_row ->> 'id', v_before, v_after,
    jsonb_strip_nulls(jsonb_build_object(
      'client_id', case when v_entity = 'client' then v_row ->> 'id' else v_row ->> 'client_id' end,
      'contract_id', case when v_entity = 'contract' then v_row ->> 'id' else v_row ->> 'contract_id' end)));
  return null;
end $$;
reset role;

-- ── 2. what nl_workflow may read and write on the Phase 3 tables ────────────────────────────────────────────────────
grant select on public.corporations, public.clients, public.suppliers, public.contracts, public.shareholders,
  public.bank_accounts, public.time_entries, public.documents, public.corporation_gst_registrations,
  public.corporation_gst_methods, public.opening_balance_sets, public.opening_balance_lines to nl_workflow;
grant update (recurring_next_date) on public.contracts to nl_workflow;
grant update (status) on public.time_entries to nl_workflow;

-- FORCE RLS: nl_workflow needs a policy on every table it touches (the grants above and in later migrations limit what it can do)
do $$
declare t text;
begin
  for t in select unnest(array['corporations', 'clients', 'suppliers', 'contracts', 'shareholders', 'bank_accounts',
      'time_entries', 'documents', 'corporation_gst_registrations', 'corporation_gst_methods', 'opening_balance_sets',
      'opening_balance_lines'])
  loop
    execute format('create policy %1$s_workflow_read on public.%1$s for select to nl_workflow using (true)', t);
  end loop;
  for t in select unnest(array['bank_accounts', 'shareholders', 'contracts', 'time_entries'])
  loop
    execute format('create policy %1$s_workflow_update on public.%1$s for update to nl_workflow using (true) with check (true)', t);
  end loop;
end $$;

-- ── 3. ledger_account_id on bank accounts and shareholders ──────────────────────────────────────────────────────────
alter table public.bank_accounts add column ledger_account_id uuid;
alter table public.shareholders add column ledger_account_id uuid;
alter table public.bank_accounts add constraint bank_accounts_ledger_account_fk
  foreign key (corporation_id, ledger_account_id) references ledger.accounts (corporation_id, id);
alter table public.shareholders add constraint shareholders_ledger_account_fk
  foreign key (corporation_id, ledger_account_id) references ledger.accounts (corporation_id, id);
grant update (ledger_account_id) on public.bank_accounts, public.shareholders to nl_workflow;
create unique index bank_accounts_ledger_account_idx on public.bank_accounts (ledger_account_id) where ledger_account_id is not null;
create unique index shareholders_ledger_account_idx on public.shareholders (ledger_account_id) where ledger_account_id is not null;

-- Once an account carries a ledger account, its type (asset side or liability side) and currency cannot change (Review 15).
create function private.bank_account_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ledger_account_id is not null and (new.account_type is distinct from old.account_type
      or new.currency is distinct from old.currency or new.ledger_account_id is distinct from old.ledger_account_id) then
    if current_user = 'nl_workflow' and old.ledger_account_id is not null and new.ledger_account_id is not distinct from old.ledger_account_id
       and new.account_type is not distinct from old.account_type and new.currency is not distinct from old.currency then
      return new;
    end if;
    raise exception 'This account already has postings, so its type and currency can no longer change. Add a new account instead.'
      using errcode = '22023';
  end if;
  return new;
end $$;
grant execute on function private.bank_account_freeze() to postgres;
create trigger bank_accounts_f_freeze before update on public.bank_accounts
  for each row execute function private.bank_account_freeze();

-- ── 4. creating the ledger account of a record: same transaction as the posting that needs it ──────────────────────────
create function private.next_free_account_code(p_corporation uuid, p_from integer, p_to integer) returns text
language plpgsql set search_path = '' as $$
declare v integer;
begin
  select g into v from pg_catalog.generate_series(p_from, p_to) g
   where not exists (select 1 from ledger.accounts a where a.corporation_id = p_corporation and a.code = g::text)
   order by g limit 1;
  if v is null then
    raise exception 'There is no free account number left for this kind of account.' using errcode = '22023';
  end if;
  return v::text;
end $$;

-- Idempotent: returns the existing account when the record already has one. The advisory lock serialises the code scan for a
-- corporation (two first postings at once must not pick the same code).
create function private.ensure_record_account(p_corporation uuid, p_kind text, p_record uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_name text; v_type text; v_existing uuid; v_id uuid;
  v_key text; v_acct_type text; v_from integer; v_to integer; v_label text; v_cur text;
begin
  if p_kind = 'bank' then
    select b.ledger_account_id into v_existing from public.bank_accounts b where b.corporation_id = p_corporation and b.id = p_record;
  elsif p_kind = 'shareholder' then
    select s.ledger_account_id into v_existing from public.shareholders s where s.corporation_id = p_corporation and s.id = p_record;
  end if;
  if v_existing is not null then
    return v_existing;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ledger_account:' || p_corporation::text, 0));
  if p_kind = 'bank' then
    select b.ledger_account_id, b.workspace_id, b.name, b.account_type, b.currency into v_existing, v_ws, v_name, v_type, v_cur
      from public.bank_accounts b where b.corporation_id = p_corporation and b.id = p_record for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_cur <> 'CAD' then
      raise exception 'Only Canadian-dollar accounts can be used for now. Foreign-currency accounts are not supported yet.' using errcode = '22023';
    end if;
    if v_type in ('credit_card', 'line_of_credit') then
      v_key := 'card:' || p_record::text; v_acct_type := 'liability'; v_from := 2170; v_to := 2199; v_label := 'Card';
    else
      v_key := 'bank:' || p_record::text; v_acct_type := 'asset'; v_from := 1010; v_to := 1099; v_label := 'Bank';
    end if;
  elsif p_kind = 'shareholder' then
    select s.ledger_account_id, s.workspace_id, s.name into v_existing, v_ws, v_name
      from public.shareholders s where s.corporation_id = p_corporation and s.id = p_record for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    v_key := 'shareholder_loan:' || p_record::text; v_acct_type := 'liability'; v_from := 2610; v_to := 2699;
    v_label := 'Shareholder loan';
  else
    raise exception 'unknown record kind %', p_kind using errcode = '22023';
  end if;
  if v_existing is not null then
    return v_existing;
  end if;
  insert into ledger.accounts (workspace_id, corporation_id, code, name, account_type, is_system, system_key, allow_manual_posting)
  values (v_ws, p_corporation, private.next_free_account_code(p_corporation, v_from, v_to),
          pg_catalog.left(v_label || ' - ' || v_name, 120), v_acct_type, true, v_key, true)
  returning id into v_id;
  if p_kind = 'bank' then
    update public.bank_accounts set ledger_account_id = v_id where corporation_id = p_corporation and id = p_record;
  else
    update public.shareholders set ledger_account_id = v_id where corporation_id = p_corporation and id = p_record;
  end if;
  return v_id;
end $$;

-- ── 5. number sequences ──────────────────────────────────────────────────────────────────────────────────────────────
create table public.number_sequences (
  workspace_id   uuid not null,
  corporation_id uuid not null,
  kind           text not null check (kind in ('invoice', 'credit_note')),
  prefix         text not null check (prefix ~ '^[A-Za-z0-9_-]{0,12}$'),
  padding        smallint not null default 4 check (padding between 1 and 10),
  include_year   boolean not null default false,
  next_value     bigint not null default 1 check (next_value >= 1),
  updated_at     timestamptz not null default now(),
  primary key (corporation_id, kind),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id)
);
alter table public.number_sequences enable row level security;
alter table public.number_sequences force row level security;
grant select on public.number_sequences to authenticated;
grant select, insert, update on public.number_sequences to nl_workflow, nl_definer;
create policy number_sequences_read on public.number_sequences for select to authenticated
  using (corporation_id = any (((select private.corporations_with('invoice.read')))::uuid[]));
create policy number_sequences_workflow on public.number_sequences for all to nl_workflow using (true) with check (true);
create policy number_sequences_definer on public.number_sequences for all to nl_definer using (true) with check (true);

create function private.format_document_number(p_prefix text, p_padding integer, p_include_year boolean, p_year integer, p_value bigint)
returns text language sql immutable set search_path = '' as $$
  select p_prefix || case when p_include_year then p_year::text || '-' else '' end
         || pg_catalog.lpad(p_value::text, p_padding, '0')
$$;

-- The numbering format is configurable per corporation (spec 10.3). The counter is never changed here.
create function public.set_numbering_format(p_corporation_id uuid, p_kind text, p_prefix text, p_padding integer, p_include_year boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  if p_corporation_id is null or not (p_corporation_id = any (private.corporations_with('corporation.operational_settings'))) then
    raise exception 'You do not have permission to do this.' using errcode = '42501';
  end if;
  if p_kind not in ('invoice', 'credit_note') or p_prefix !~ '^[A-Za-z0-9_-]{0,12}$' or p_padding not between 1 and 10 then
    raise exception 'That numbering format is not allowed.' using errcode = '22023';
  end if;
  select c.workspace_id into v_ws from public.corporations c where c.id = p_corporation_id;
  insert into public.number_sequences as n (workspace_id, corporation_id, kind, prefix, padding, include_year)
  values (v_ws, p_corporation_id, p_kind, p_prefix, p_padding, coalesce(p_include_year, false))
  on conflict (corporation_id, kind) do update set prefix = excluded.prefix, padding = excluded.padding,
    include_year = excluded.include_year, updated_at = now();
end $$;
grant execute on function public.set_numbering_format(uuid, text, text, integer, boolean) to authenticated;

-- ── 6. rates and rules: effective-dated, sourced, with a verification status ────────────────────────────────────────────
create table ref.gst_hst_rates (
  id                  uuid primary key default gen_random_uuid(),
  jurisdiction        text not null check (jurisdiction in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  tax_name            text not null check (tax_name in ('GST', 'HST')),
  rate                numeric(7,4) not null check (rate >= 0 and rate <= 100),
  effective_from      date not null,
  effective_to        date,
  source_url          text not null,
  verified_at         date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes               text,
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (jurisdiction with =, daterange(effective_from, effective_to, '[]') with &&)
);
create table ref.expense_tax_rules (
  id                  uuid primary key default gen_random_uuid(),
  rule_type           text not null check (rule_type in ('meals_itc_percent', 'meals_deduction_percent')),
  value               numeric(7,4) not null check (value >= 0 and value <= 100),
  effective_from      date not null,
  effective_to        date,
  source_url          text not null,
  verified_at         date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes               text,
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (rule_type with =, daterange(effective_from, effective_to, '[]') with &&)
);
create table ref.vehicle_rate_rules (
  id                  uuid primary key default gen_random_uuid(),
  region              text not null check (region in ('provinces', 'territories')),
  first_km_limit      integer not null default 5000 check (first_km_limit > 0),
  rate_first          numeric(7,4) not null check (rate_first >= 0),
  rate_after          numeric(7,4) not null check (rate_after >= 0),
  effective_from      date not null,
  effective_to        date,
  source_url          text not null,
  verified_at         date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes               text,
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (region with =, daterange(effective_from, effective_to, '[]') with &&)
);
do $$
declare t text;
begin
  for t in select unnest(array['gst_hst_rates', 'expense_tax_rules', 'vehicle_rate_rules'])
  loop
    execute format('alter table ref.%I enable row level security', t);
    execute format('alter table ref.%I force row level security', t);
    execute format('grant select on ref.%I to authenticated, nl_workflow', t);
    execute format('create policy %1$s_read on ref.%1$I for select to authenticated, nl_workflow using (true)', t);
    execute format('insert into ref.table_classes (table_name, class) values (%L, %L)', 'ref.' || t, 'global_reference');
  end loop;
end $$;

-- ── 7. expense categories (customisable; each maps to an expense account) and supplier defaults ────────────────────────
create table public.expense_categories (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null,
  corporation_id         uuid not null,
  name                   text not null check (char_length(btrim(name)) between 1 and 100),
  group_name             text not null check (char_length(btrim(group_name)) between 1 and 60),
  ledger_account_id      uuid not null,
  is_meal                boolean not null default false,
  default_classification text not null default 'operating' check (default_classification in ('operating', 'capital')),
  is_system              boolean not null default false,
  status                 text not null default 'active' check (status in ('active', 'archived')),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, ledger_account_id) references ledger.accounts (corporation_id, id),
  unique (corporation_id, id)
);
create unique index expense_categories_name_idx on public.expense_categories (corporation_id, lower(name));
create index expense_categories_corp_idx on public.expense_categories (corporation_id, status, group_name);
alter table public.expense_categories enable row level security;
alter table public.expense_categories force row level security;
grant select on public.expense_categories to authenticated;
grant select, insert, update on public.expense_categories to nl_workflow;
create policy expense_categories_read on public.expense_categories for select to authenticated
  using (corporation_id = any (((select private.corporations_with('expense.read')))::uuid[]));
create policy expense_categories_workflow on public.expense_categories for all to nl_workflow using (true) with check (true);
create trigger expense_categories_a_set_workspace before insert on public.expense_categories
  for each row execute function private.set_workspace_from_corporation();
create trigger expense_categories_b_guard_tenant before update on public.expense_categories
  for each row execute function private.reject_tenant_column_change();
create trigger expense_categories_c_stamp before insert or update on public.expense_categories
  for each row execute function private.stamp_actor();
insert into ref.table_classes (table_name, class) values
  ('public.number_sequences', 'workflow_only'), ('public.expense_categories', 'workflow_only');

alter table public.suppliers add column default_category_id uuid;
alter table public.suppliers add column default_tax_code text check (default_tax_code is null or char_length(default_tax_code) <= 40);
alter table public.suppliers add constraint suppliers_default_category_fk
  foreign key (corporation_id, default_category_id) references public.expense_categories (corporation_id, id);
grant insert (default_category_id, default_tax_code), update (default_category_id, default_tax_code) on public.suppliers to authenticated;

-- Default categories and their accounts. Accounts are ordinary (not system) expense accounts a user may rename; the codes avoid
-- the system accounts. Idempotent per corporation.
create function ledger.seed_default_categories(p_corporation uuid, p_workspace uuid) returns integer
language plpgsql set search_path = '' as $$
declare v_n integer := 0; r record; v_acct uuid;
begin
  if exists (select 1 from public.expense_categories c where c.corporation_id = p_corporation) then
    return 0;
  end if;
  for r in select * from (values
    ('6200', 'Office rent', 'Office and operating', false, 'operating'),
    ('6210', 'Coworking', 'Office and operating', false, 'operating'),
    ('6220', 'Office supplies', 'Office and operating', false, 'operating'),
    ('6230', 'Utilities', 'Office and operating', false, 'operating'),
    ('6240', 'Telephone', 'Office and operating', false, 'operating'),
    ('6250', 'Internet', 'Office and operating', false, 'operating'),
    ('6260', 'Repairs and maintenance', 'Office and operating', false, 'operating'),
    ('6270', 'Small equipment', 'Office and operating', false, 'operating'),
    ('6280', 'Postage', 'Office and operating', false, 'operating'),
    ('6300', 'Accounting and bookkeeping', 'Professional services', false, 'operating'),
    ('6310', 'Legal', 'Professional services', false, 'operating'),
    ('6320', 'Consulting', 'Professional services', false, 'operating'),
    ('6330', 'Memberships and licences', 'Professional services', false, 'operating'),
    ('6340', 'Insurance', 'Professional services', false, 'operating'),
    ('6400', 'Software subscriptions', 'Technology', false, 'operating'),
    ('6410', 'Cloud and website hosting', 'Technology', false, 'operating'),
    ('6420', 'Domains and website development', 'Technology', false, 'operating'),
    ('6430', 'Development and project tools', 'Technology', false, 'operating'),
    ('6440', 'Computer equipment', 'Technology', false, 'capital'),
    ('6500', 'Advertising and digital marketing', 'Marketing', false, 'operating'),
    ('6510', 'Printing and promotional materials', 'Marketing', false, 'operating'),
    ('6520', 'Branding and graphic design', 'Marketing', false, 'operating'),
    ('6600', 'Fuel', 'Vehicle', false, 'operating'),
    ('6610', 'Vehicle insurance', 'Vehicle', false, 'operating'),
    ('6620', 'Vehicle maintenance and repairs', 'Vehicle', false, 'operating'),
    ('6630', 'Parking and tolls', 'Vehicle', false, 'operating'),
    ('6640', 'Vehicle lease payments', 'Vehicle', false, 'operating'),
    ('6650', 'Vehicle loan interest', 'Vehicle', false, 'operating'),
    ('6720', 'Flights', 'Travel', false, 'operating'),
    ('6730', 'Accommodation', 'Travel', false, 'operating'),
    ('6740', 'Ground transportation', 'Travel', false, 'operating'),
    ('6750', 'Conferences', 'Travel', false, 'operating'),
    ('6760', 'Other travel expenses', 'Travel', false, 'operating'),
    ('6800', 'Business meals', 'Meals and entertainment', true, 'operating'),
    ('6810', 'Client meetings', 'Meals and entertainment', true, 'operating'),
    ('6820', 'Entertainment', 'Meals and entertainment', true, 'operating'),
    ('6830', 'Business events', 'Meals and entertainment', true, 'operating'),
    ('6870', 'Bank charges', 'Other', false, 'operating'),
    ('6871', 'Merchant processing fees', 'Other', false, 'operating'),
    ('6872', 'Business fees', 'Other', false, 'operating')
  ) as d (code, name, grp, meal, cls)
  loop
    insert into ledger.accounts (workspace_id, corporation_id, code, name, account_type, is_system, allow_manual_posting)
    values (p_workspace, p_corporation, r.code, r.name, 'expense', false, true)
    on conflict (corporation_id, code) do nothing;
    select a.id into v_acct from ledger.accounts a where a.corporation_id = p_corporation and a.code = r.code;
    insert into public.expense_categories (workspace_id, corporation_id, name, group_name, ledger_account_id, is_meal,
      default_classification, is_system)
    values (p_workspace, p_corporation, r.name, r.grp, v_acct, r.meal, r.cls, true)
    on conflict do nothing;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create function ledger.provision_categories_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform ledger.seed_default_categories(new.id, new.workspace_id);
  return null;
end $$;
-- fires after corporations_provision_ledger (alphabetical order of trigger names)
create trigger corporations_provision_z_categories after insert on public.corporations
  for each row execute function ledger.provision_categories_trigger();

-- ── 8. the chart of accounts: changes only through workflow functions ───────────────────────────────────────────────
grant update (name, is_active, gifi_code, gifi_code_when_credit, gifi_code_when_debit) on ledger.accounts to nl_workflow;

create function workflow.create_account(p_actor_user_id uuid, p_corporation_id uuid, p_code text, p_name text, p_account_type text,
  p_gifi_code text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'corporation.operational_settings') g;
  if p_code is null or p_code !~ '^[0-9]{4,6}$' or p_name is null or char_length(btrim(p_name)) not between 1 and 120
     or p_account_type not in ('asset', 'liability', 'equity', 'revenue', 'expense') then
    raise exception 'Enter a 4 to 6 digit account number, a name and an account type.' using errcode = '22023';
  end if;
  if p_gifi_code is not null and p_gifi_code !~ '^[0-9]{4}$' then
    raise exception 'A GIFI code has four digits.' using errcode = '22023';
  end if;
  insert into ledger.accounts (workspace_id, corporation_id, code, name, account_type, gifi_code, is_system, allow_manual_posting)
  values (v_ws, p_corporation_id, p_code, btrim(p_name), p_account_type, p_gifi_code, false, true)
  returning id into v_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'account.created', 'account', v_id::text, null,
    pg_catalog.jsonb_build_object('code', p_code, 'name', btrim(p_name), 'account_type', p_account_type));
  return v_id;
exception when unique_violation then
  raise exception 'An account with that number already exists.' using errcode = '23505';
end $$;

create function workflow.update_account(p_actor_user_id uuid, p_corporation_id uuid, p_account_id uuid, p_name text,
  p_is_active boolean, p_gifi_code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_acct ledger.accounts;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'corporation.operational_settings') g;
  select * into v_acct from ledger.accounts a where a.corporation_id = p_corporation_id and a.id = p_account_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'Enter a name for the account.' using errcode = '22023';
  end if;
  if p_gifi_code is not null and p_gifi_code !~ '^[0-9]{4}$' then
    raise exception 'A GIFI code has four digits.' using errcode = '22023';
  end if;
  if v_acct.is_system and not p_is_active then
    raise exception 'A system account cannot be deactivated.' using errcode = '22023';
  end if;
  if v_acct.is_active and not p_is_active and exists (
       select 1 from public.expense_categories c
        where c.corporation_id = p_corporation_id and c.ledger_account_id = p_account_id and c.status = 'active') then
    raise exception 'An active expense category still uses this account. Archive or move the category first.' using errcode = '22023';
  end if;
  update ledger.accounts set name = btrim(p_name), is_active = p_is_active, gifi_code = p_gifi_code
   where corporation_id = p_corporation_id and id = p_account_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'account.updated', 'account', p_account_id::text,
    pg_catalog.jsonb_build_object('name', v_acct.name, 'is_active', v_acct.is_active, 'gifi_code', v_acct.gifi_code),
    pg_catalog.jsonb_build_object('name', btrim(p_name), 'is_active', p_is_active, 'gifi_code', p_gifi_code));
end $$;

-- ── 9. expense categories through a workflow (they reference a ledger account) ──────────────────────────────────────────
create function workflow.save_expense_category(p_actor_user_id uuid, p_corporation_id uuid, p_category_id uuid, p_name text,
  p_group_name text, p_ledger_account_id uuid, p_is_meal boolean, p_default_classification text, p_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid := p_category_id; v_type text; v_active boolean;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  select a.account_type, a.is_active and not a.is_system into v_type, v_active from ledger.accounts a
   where a.corporation_id = p_corporation_id and a.id = p_ledger_account_id;
  if not found or v_type <> 'expense' or not v_active then
    raise exception 'A category must use an active, non-system expense account of this corporation.' using errcode = '22023';
  end if;
  if p_default_classification not in ('operating', 'capital') or p_status not in ('active', 'archived') then
    raise exception 'Invalid category settings.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.expense_categories (workspace_id, corporation_id, name, group_name, ledger_account_id, is_meal,
      default_classification, status)
    values (v_ws, p_corporation_id, btrim(p_name), btrim(p_group_name), p_ledger_account_id, coalesce(p_is_meal, false),
      p_default_classification, p_status) returning id into v_id;
  else
    update public.expense_categories set name = btrim(p_name), group_name = btrim(p_group_name),
      ledger_account_id = p_ledger_account_id, is_meal = coalesce(p_is_meal, false),
      default_classification = p_default_classification, status = p_status, updated_at = now()
     where corporation_id = p_corporation_id and id = v_id;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  end if;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'expense_category.saved', 'expense_category', v_id::text,
    null, pg_catalog.jsonb_build_object('name', btrim(p_name), 'ledger_account_id', p_ledger_account_id, 'status', p_status));
  return v_id;
exception when unique_violation then
  raise exception 'You already have a category with that name.' using errcode = '23505';
end $$;

grant execute on function workflow.create_account(uuid, uuid, text, text, text, text),
  workflow.update_account(uuid, uuid, uuid, text, boolean, text),
  workflow.save_expense_category(uuid, uuid, uuid, text, text, uuid, boolean, text, text) to service_role;

-- ── freeze: once a workflow row has its ledger entry it can never change or disappear (even for nl_workflow) ──────────────
create function private.freeze_posted_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if to_jsonb(old) ->> 'entry_id' is not null then raise exception 'A recorded transaction cannot be deleted.' using errcode = '42501'; end if;
    return old;
  end if;
  if to_jsonb(old) ->> 'entry_id' is not null and (to_jsonb(new) - 'updated_at' - 'updated_by') is distinct from (to_jsonb(old) - 'updated_at' - 'updated_by') then
    raise exception 'A recorded transaction cannot be changed.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.freeze_posted_row() to postgres;

-- ── 10. ownership: workflow functions and their helpers belong to nl_workflow ──────────────────────────────────────────
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'workflow' and p.proname in ('create_account', 'update_account', 'save_expense_category'))
       or (n.nspname = 'private' and p.proname in ('next_free_account_code', 'ensure_record_account'))
       or (n.nspname = 'ledger' and p.proname in ('seed_default_categories', 'provision_categories_trigger'))
  loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;
alter function public.set_numbering_format(uuid, text, text, integer, boolean) owner to nl_definer;
alter function private.format_document_number(text, integer, boolean, integer, bigint) owner to nl_workflow;
-- CREATE TRIGGER needs EXECUTE for postgres on definer-owned trigger functions
set role nl_workflow;
grant execute on function ledger.provision_categories_trigger() to postgres;
reset role;
grant execute on function private.bank_account_freeze() to nl_workflow;

-- backfill categories for corporations that already exist
do $$
declare c record;
begin
  for c in select id, workspace_id from public.corporations loop
    perform ledger.seed_default_categories(c.id, c.workspace_id);
  end loop;
end $$;

revoke create on schema private, public, workflow, ledger from nl_workflow;
revoke create on schema private, public from nl_definer;
