-- Phase 3 / 2 of 3: clients, contacts, suppliers, contracts and time entries.
-- Design: docs/database/SCHEMA.md §5; DECISIONS D-74 to D-80; Fable Review 13.
--
-- Every table: tenant columns with composite foreign keys, RLS with capability-checked USING/WITH CHECK (write capabilities are
-- empty for suspended, closed and lapsed workspaces), column-level grants, the workspace/tenant-column guards, the actor stamp
-- and the audit trigger. No row is ever hard-deleted except contacts, document links and unbilled time entries.

grant create on schema private, public to nl_definer;

-- ── clients ──────────────────────────────────────────────────────────────────────────────────────────
create table public.clients (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null,
  corporation_id        uuid not null,
  name                  text not null check (char_length(name) between 1 and 200),
  company_name          text check (company_name is null or char_length(company_name) between 1 and 200),
  email                 text check (email is null or (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone                 text check (phone is null or char_length(phone) between 3 and 40),
  website               text check (website is null or (char_length(website) <= 200 and website ~* '^https?://')),
  billing_address_line1 text check (billing_address_line1 is null or char_length(billing_address_line1) between 1 and 200),
  billing_address_line2 text check (billing_address_line2 is null or char_length(billing_address_line2) between 1 and 200),
  billing_city          text check (billing_city is null or char_length(billing_city) between 1 and 100),
  billing_region        text check (billing_region is null or char_length(billing_region) between 1 and 60),
  billing_postal_code   text check (billing_postal_code is null or char_length(billing_postal_code) between 1 and 12),
  billing_country       text not null default 'CA' check (billing_country ~ '^[A-Z]{2}$'),
  tax_identifier        text check (tax_identifier is null or char_length(tax_identifier) between 1 and 40),
  payment_terms_days    smallint not null default 30 check (payment_terms_days between 0 and 365),
  currency              text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  province_for_tax      text check (province_for_tax in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  is_non_resident       boolean not null default false,
  notes                 text check (notes is null or char_length(notes) <= 4000),
  status                text not null default 'active' check (status in ('active', 'archived')),
  created_by            uuid references auth.users (id) on delete set null,
  updated_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id)
);
create index clients_list_idx on public.clients (corporation_id, status, lower(name));

create table public.client_contacts (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  client_id      uuid not null,
  name           text not null check (char_length(name) between 1 and 200),
  email          text check (email is null or (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone          text check (phone is null or char_length(phone) between 3 and 40),
  position       text check (position is null or char_length(position) between 1 and 100),
  is_primary     boolean not null default false,
  created_by     uuid references auth.users (id) on delete set null,
  updated_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  unique (corporation_id, id)
);
create index client_contacts_client_idx on public.client_contacts (corporation_id, client_id, created_at);
create unique index client_contacts_one_primary on public.client_contacts (client_id) where is_primary;

-- One primary contact per client, kept by the database: marking a contact primary unsets the others, the first contact of a client
-- is primary, and deleting the primary promotes the oldest remaining one. Runs as the caller (RLS and grants apply).
create function private.contacts_primary_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and not new.is_primary
     and not exists (select 1 from public.client_contacts c where c.client_id = new.client_id) then
    new.is_primary := true;
  end if;
  if new.is_primary then
    update public.client_contacts c set is_primary = false
     where c.corporation_id = new.corporation_id and c.client_id = new.client_id and c.is_primary and c.id <> new.id;
  end if;
  return new;
end $$;
create function private.contacts_primary_after_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.is_primary and not exists (select 1 from public.client_contacts c where c.client_id = old.client_id and c.is_primary) then
    update public.client_contacts c set is_primary = true
     where c.id = (select x.id from public.client_contacts x where x.client_id = old.client_id order by x.created_at, x.id limit 1);
  end if;
  return null;
end $$;
-- ── suppliers ────────────────────────────────────────────────────────────────────────────────────────
-- Default category and default tax code arrive with the expense categories in Phase 4.
create table public.suppliers (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  name           text not null check (char_length(name) between 1 and 200),
  email          text check (email is null or (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone          text check (phone is null or char_length(phone) between 3 and 40),
  website        text check (website is null or (char_length(website) <= 200 and website ~* '^https?://')),
  tax_number     text check (tax_number is null or char_length(tax_number) between 1 and 40),
  notes          text check (notes is null or char_length(notes) <= 4000),
  status         text not null default 'active' check (status in ('active', 'archived')),
  created_by     uuid references auth.users (id) on delete set null,
  updated_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id)
);
create unique index suppliers_name_idx on public.suppliers (corporation_id, lower(name));

-- ── contracts ────────────────────────────────────────────────────────────────────────────────────────
-- contract_type is the commercial arrangement (spec 9.2); billing_model is how it is billed: it decides which rate column is
-- required, which time unit applies and whether time on it can be billable (SCHEMA §5; kept as two columns, Fable Review 13).
create table public.contracts (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null,
  corporation_id        uuid not null,
  client_id             uuid not null,
  contract_number       text not null check (char_length(contract_number) between 1 and 40),
  title                 text not null check (char_length(title) between 1 and 200),
  description           text check (description is null or char_length(description) <= 4000),
  contract_type         text not null check (contract_type in ('hourly', 'daily', 'fixed', 'retainer', 'milestone', 'custom')),
  billing_model         text not null check (billing_model in ('time_hours', 'time_days', 'fixed', 'recurring', 'milestone', 'manual')),
  hourly_rate           numeric(19,2) check (hourly_rate >= 0),
  daily_rate            numeric(19,2) check (daily_rate >= 0),
  fixed_amount          numeric(19,2) check (fixed_amount >= 0),
  monthly_retainer      numeric(19,2) check (monthly_retainer >= 0),
  expected_hours        numeric(9,2) check (expected_hours > 0),
  start_date            date,
  end_date              date,
  currency              text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  billing_frequency     text check (billing_frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'on_completion', 'custom')),
  payment_terms_days    smallint check (payment_terms_days between 0 and 365),
  recurring_cadence     text check (recurring_cadence in ('weekly', 'biweekly', 'monthly', 'quarterly', 'custom')),
  recurring_interval_days smallint check (recurring_interval_days between 1 and 366),
  recurring_next_date   date,
  renewal_reminder_days smallint check (renewal_reminder_days between 0 and 365),
  status                text not null default 'draft' check (status in ('draft', 'active', 'on_hold', 'completed', 'cancelled', 'archived')),
  created_by            uuid references auth.users (id) on delete set null,
  updated_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, contract_number),
  check (end_date is null or start_date is null or end_date >= start_date),
  -- the rate implied by the billing model is required, and rates the model does not use are not stored
  check (billing_model <> 'time_hours' or hourly_rate is not null),
  check (billing_model <> 'time_days' or daily_rate is not null),
  check (billing_model <> 'fixed' or fixed_amount is not null),
  check (billing_model <> 'recurring' or monthly_retainer is not null),
  check (hourly_rate is null or billing_model = 'time_hours'),
  check (daily_rate is null or billing_model = 'time_days'),
  check (monthly_retainer is null or billing_model = 'recurring'),
  check (fixed_amount is null or billing_model in ('fixed', 'milestone')),
  -- type and model agree (custom may use any model)
  check (contract_type = 'custom'
         or (contract_type = 'hourly' and billing_model = 'time_hours')
         or (contract_type = 'daily' and billing_model = 'time_days')
         or (contract_type = 'fixed' and billing_model = 'fixed')
         or (contract_type = 'retainer' and billing_model = 'recurring')
         or (contract_type = 'milestone' and billing_model = 'milestone')),
  check (recurring_interval_days is null or coalesce(recurring_cadence = 'custom', false)),
  check (recurring_cadence is distinct from 'custom' or recurring_interval_days is not null),
  check (recurring_next_date is null or recurring_cadence is not null),
  check (renewal_reminder_days is null or end_date is not null)
);
create index contracts_list_idx on public.contracts (corporation_id, status, client_id);
create index contracts_client_idx on public.contracts (corporation_id, client_id);

-- ── time entries ─────────────────────────────────────────────────────────────────────────────────────
-- status is derived: billable entries are `unbilled`, others `non_billable`; `invoiced` is set only by the Phase 4 invoice
-- workflow (nl_workflow), and an invoiced entry cannot be changed or deleted by anyone else. The invoice-line link is a
-- Phase 4 table (invoice_line_time_entries with time_entry_id UNIQUE).
create table public.time_entries (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  contract_id       uuid not null,
  entry_date        date not null check (entry_date between date '2000-01-01' and date '2100-12-31'),
  quantity          numeric(9,2) not null check (quantity > 0),
  unit              text not null check (unit in ('hours', 'days')),
  description       text check (description is null or char_length(description) <= 1000),
  is_billable       boolean not null default true,
  status            text not null default 'unbilled' check (status in ('unbilled', 'invoiced', 'non_billable')),
  client_request_id uuid,
  created_by        uuid references auth.users (id) on delete set null,
  updated_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, contract_id) references public.contracts (corporation_id, id),
  unique (corporation_id, id),
  check ((unit = 'hours' and quantity <= 24) or (unit = 'days' and quantity <= 1)),
  check (status <> 'unbilled' or is_billable),
  check (status <> 'non_billable' or not is_billable)
);
create unique index time_entries_client_request_idx on public.time_entries (corporation_id, client_request_id)
  where client_request_id is not null;
create index time_entries_date_idx on public.time_entries (corporation_id, entry_date);
create index time_entries_contract_idx on public.time_entries (corporation_id, contract_id, entry_date);
create index time_entries_unbilled_idx on public.time_entries (corporation_id, contract_id, entry_date) where status = 'unbilled';

-- Unit, billability and lifecycle rules. SECURITY INVOKER on purpose: the write-identity test (`current_user = 'nl_workflow'`)
-- must see the real caller (inside a definer function current_user is the function owner). It reads the contract under the
-- caller's own row-level security: every role holding time.write also holds contract.read (a unit test pins that), and a
-- contract the caller cannot see is "not found", never a guess.
create function private.time_entries_rules() returns trigger
language plpgsql set search_path = '' as $$
declare v_contract public.contracts;
begin
  if current_user = 'nl_workflow' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'invoiced' then
    raise exception 'This time entry is on an invoice and cannot be changed.' using errcode = '42501';
  end if;
  select * into v_contract from public.contracts c where c.corporation_id = new.corporation_id and c.id = new.contract_id;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if (tg_op = 'INSERT' or new.contract_id is distinct from old.contract_id) and v_contract.status in ('cancelled', 'archived') then
    raise exception 'Time cannot be added to a cancelled or archived contract.' using errcode = '22023';
  end if;
  if v_contract.billing_model = 'time_hours' and new.unit <> 'hours' then
    raise exception 'This contract is billed by the hour, so time is entered in hours.' using errcode = '22023';
  end if;
  if v_contract.billing_model = 'time_days' and new.unit <> 'days' then
    raise exception 'This contract is billed by the day, so time is entered in days.' using errcode = '22023';
  end if;
  if new.is_billable and v_contract.billing_model not in ('time_hours', 'time_days') then
    raise exception 'Time on this contract is not billed from time entries, so it must be marked non-billable.' using errcode = '22023';
  end if;
  new.status := case when new.is_billable then 'unbilled' else 'non_billable' end;
  return new;
end $$;
create function private.time_entries_no_delete_invoiced() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'invoiced' and current_user <> 'nl_workflow' then
    raise exception 'This time entry is on an invoice and cannot be deleted.' using errcode = '42501';
  end if;
  return old;
end $$;

-- ── triggers ─────────────────────────────────────────────────────────────────────────────────────────
-- CREATE TRIGGER needs EXECUTE for postgres; definer functions owned by nl_definer lost that grant with the ownership change.
set role nl_definer;
grant execute on function private.set_workspace_from_corporation(), private.audit_row() to postgres;
reset role;
grant execute on function private.time_entries_rules() to postgres;

do $$
declare t record;
begin
  for t in select * from (values
      ('clients', 'client'), ('client_contacts', 'client_contact'), ('suppliers', 'supplier'),
      ('contracts', 'contract'), ('time_entries', 'time_entry')) v(tbl, entity)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_b_guard_tenant before update on public.%1$s for each row execute function private.reject_tenant_column_change()', t.tbl);
    execute format('create trigger %1$s_c_stamp before insert or update on public.%1$s for each row execute function private.stamp_actor()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
  end loop;
  for t in select unnest(array['clients', 'suppliers', 'contracts']) tbl
  loop
    execute format('create trigger %1$s_d_archive before insert or update on public.%1$s for each row execute function private.guard_archive()', t.tbl);
  end loop;
end $$;
create trigger client_contacts_d_primary before insert or update on public.client_contacts
  for each row execute function private.contacts_primary_before();
create trigger client_contacts_y_after_delete after delete on public.client_contacts
  for each row execute function private.contacts_primary_after_delete();
create trigger time_entries_d_rules before insert or update on public.time_entries
  for each row execute function private.time_entries_rules();
create trigger time_entries_e_no_delete before delete on public.time_entries
  for each row execute function private.time_entries_no_delete_invoiced();

-- ── privileges ───────────────────────────────────────────────────────────────────────────────────────
grant select on public.clients, public.client_contacts, public.suppliers, public.contracts, public.time_entries to authenticated;

grant insert (corporation_id, name, company_name, email, phone, website, billing_address_line1, billing_address_line2,
              billing_city, billing_region, billing_postal_code, billing_country, tax_identifier, payment_terms_days, currency,
              province_for_tax, is_non_resident, notes, status),
      update (name, company_name, email, phone, website, billing_address_line1, billing_address_line2, billing_city,
              billing_region, billing_postal_code, billing_country, tax_identifier, payment_terms_days, currency,
              province_for_tax, is_non_resident, notes, status)
  on public.clients to authenticated;
grant insert (corporation_id, client_id, name, email, phone, position, is_primary),
      update (name, email, phone, position, is_primary),
      delete
  on public.client_contacts to authenticated;
grant insert (corporation_id, name, email, phone, website, tax_number, notes, status),
      update (name, email, phone, website, tax_number, notes, status)
  on public.suppliers to authenticated;
grant insert (corporation_id, client_id, contract_number, title, description, contract_type, billing_model, hourly_rate,
              daily_rate, fixed_amount, monthly_retainer, expected_hours, start_date, end_date, currency, billing_frequency,
              payment_terms_days, recurring_cadence, recurring_interval_days, recurring_next_date, renewal_reminder_days, status),
      update (client_id, contract_number, title, description, contract_type, billing_model, hourly_rate, daily_rate,
              fixed_amount, monthly_retainer, expected_hours, start_date, end_date, currency, billing_frequency,
              payment_terms_days, recurring_cadence, recurring_interval_days, recurring_next_date, renewal_reminder_days, status)
  on public.contracts to authenticated;
grant insert (corporation_id, contract_id, entry_date, quantity, unit, description, is_billable, client_request_id),
      update (contract_id, entry_date, quantity, unit, description, is_billable),
      delete
  on public.time_entries to authenticated;

-- ── row level security ───────────────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['clients', 'client_contacts', 'suppliers', 'contracts', 'time_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- clients
create policy clients_select on public.clients for select to authenticated
  using (corporation_id = any (((select private.corporations_with('client.read')))::uuid[]));
create policy clients_insert on public.clients for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]));
create policy clients_update on public.clients for update to authenticated
  using (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]));
-- contacts
create policy client_contacts_select on public.client_contacts for select to authenticated
  using (corporation_id = any (((select private.corporations_with('client.read')))::uuid[]));
create policy client_contacts_insert on public.client_contacts for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]));
create policy client_contacts_update on public.client_contacts for update to authenticated
  using (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]));
create policy client_contacts_delete on public.client_contacts for delete to authenticated
  using (corporation_id = any (((select private.corporations_with('client.write')))::uuid[]));
-- suppliers
create policy suppliers_select on public.suppliers for select to authenticated
  using (corporation_id = any (((select private.corporations_with('supplier.read')))::uuid[]));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('supplier.write')))::uuid[]));
create policy suppliers_update on public.suppliers for update to authenticated
  using (corporation_id = any (((select private.corporations_with('supplier.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('supplier.write')))::uuid[]));
-- contracts
create policy contracts_select on public.contracts for select to authenticated
  using (corporation_id = any (((select private.corporations_with('contract.read')))::uuid[]));
create policy contracts_insert on public.contracts for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('contract.write')))::uuid[]));
create policy contracts_update on public.contracts for update to authenticated
  using (corporation_id = any (((select private.corporations_with('contract.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('contract.write')))::uuid[]));
-- time entries
create policy time_entries_select on public.time_entries for select to authenticated
  using (corporation_id = any (((select private.corporations_with('time.read')))::uuid[]));
create policy time_entries_insert on public.time_entries for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('time.write')))::uuid[]));
create policy time_entries_update on public.time_entries for update to authenticated
  using (corporation_id = any (((select private.corporations_with('time.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('time.write')))::uuid[]));
create policy time_entries_delete on public.time_entries for delete to authenticated
  using (corporation_id = any (((select private.corporations_with('time.write')))::uuid[]));

insert into ref.table_classes (table_name, class) values
  ('public.clients', 'tenant_business'), ('public.client_contacts', 'tenant_business'),
  ('public.suppliers', 'tenant_business'), ('public.contracts', 'tenant_business'),
  ('public.time_entries', 'tenant_business');
-- time_entries.entry_date is deliberately NOT a posting date: time is not a ledger source, and an edit to unbilled time in a
-- locked month must stay possible. The invoice that bills it carries the period guard (Phase 4). (D-79)

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres' and p.proname not in ('verified_email_of', 'mfa_factor_state')
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;
revoke create on schema private, public from nl_definer;
