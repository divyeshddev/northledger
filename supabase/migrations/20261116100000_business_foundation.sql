-- Phase 3 / 1 of 3: business foundation: generic table triggers, corporation profile columns, GST/HST and payroll
-- history, bank accounts (records only), shareholders and shareholdings, and the foreign key that closes the first
-- ledger dimension (journal_lines.shareholder_id).
-- Design: docs/database/SCHEMA.md §3, §5; DECISIONS D-74 onward; Fable Review 13.
--
-- Write model for Phase 3 (D-74):
--   * Plain records (clients, contacts, contracts, suppliers, time entries, shareholders, bank accounts, document links) take
--     direct INSERT/UPDATE/DELETE from `authenticated`, but ONLY through column-level grants, capability-checked RLS
--     (USING and WITH CHECK, including the read-only states of suspended/closed/lapsed workspaces), the tenant column
--     guard, a generic actor stamp and a generic audit trigger. Constraints in the database mirror every Zod rule.
--   * Dated history (GST/HST registration and method, payroll settings, shareholdings), the onboarding step, the opening-
--     balance draft and document edits go through SECURITY DEFINER functions owned by nl_definer (same pattern as 2a).
--   * Nothing here writes to the ledger. Ledger accounts for bank accounts and shareholders (`bank:<id>`, `shareholder_loan:<id>`)
--     are created by the Phase 4 posting workflows, not here (LEDGER-LIMITATIONS 11).

grant create on schema private, public to nl_definer;

-- ── registry: which tables are dated posting sources (catalog test: every one carries the period guard) ──
alter table ref.table_classes add column posting_date_column text
  check (posting_date_column is null or posting_date_column ~ '^[a-z_]+$');

-- ── generic triggers ─────────────────────────────────────────────────────────────────────────────────
-- Actor stamp: created_by / updated_by / updated_at come from the verified subject, never from the client.
create function private.stamp_actor() returns trigger
language plpgsql set search_path = '' as $$
declare v_uid uuid := private.current_user_id();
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

-- Long text is shortened in audit rows; the audit log is a trail, not a copy of the data.
create function private.audit_slim(p_row jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key,
           case when jsonb_typeof(e.value) = 'string' and char_length(e.value #>> '{}') > 200
                then to_jsonb(left(e.value #>> '{}', 200) || '…') else e.value end), '{}'::jsonb)
  from jsonb_each(p_row) e
  where e.key not in ('updated_at', 'updated_by', 'created_at', 'created_by', 'workspace_id', 'row_version')
$$;

-- Generic audit trigger: <entity>.created / .updated / .deleted with changed columns only. The parent ids (client, contract)
-- travel in `metadata` so a client's activity tab can include its contacts and contracts.
create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_entity text := tg_argv[0];
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_uid uuid := private.current_user_id();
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

-- Archiving is a separate capability (record.archive: Owner and Admin). `client.write` alone must not be able to
-- archive or restore through the Data API (Fable Review 13).
create function private.guard_archive() returns trigger
language plpgsql set search_path = '' as $$
declare v_corp uuid := (to_jsonb(new) ->> 'corporation_id')::uuid;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.status = 'archived')
     or (tg_op = 'UPDATE' and (new.status = 'archived') is distinct from (old.status = 'archived')) then
    if not (v_corp = any (private.corporations_with('record.archive'))) then
      raise exception 'Only an Owner or Admin can archive or restore this record.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- ── fiscal helpers for GST/HST reporting periods (own copy of ledger.year_end_on_or_after: nl_definer cannot call ledger.*; a
--    pgTAP test asserts the two agree) ────────────────────────────────────────────────────────────────
create function private.year_end_in(p_year integer, p_month integer, p_day integer) returns date
language sql immutable set search_path = '' as $$
  select (make_date(p_year, p_month, 1)
          + (least(p_day, extract(day from (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day'))::integer) - 1))
$$;

create function private.fiscal_year_start_for(p_date date, p_month integer, p_day integer) returns date
language plpgsql immutable set search_path = '' as $$
declare v_end date;
begin
  v_end := private.year_end_in(extract(year from p_date)::integer, p_month, p_day);
  if v_end < p_date then
    v_end := private.year_end_in(extract(year from p_date)::integer + 1, p_month, p_day);
  end if;
  return private.year_end_in(extract(year from v_end)::integer - 1, p_month, p_day) + 1;
end $$;

-- Start of the GST/HST reporting period that contains `p_date`: calendar months (monthly), fiscal quarters, or the fiscal year.
create function private.gst_period_start(p_frequency text, p_date date, p_month integer, p_day integer) returns date
language plpgsql immutable set search_path = '' as $$
declare v_fy date;
begin
  if p_frequency = 'monthly' then
    return date_trunc('month', p_date)::date;
  end if;
  v_fy := private.fiscal_year_start_for(p_date, p_month, p_day);
  if p_frequency = 'annual' then
    return v_fy;
  elsif p_frequency = 'quarterly' then
    return (v_fy + make_interval(months => ((extract(year from age(p_date, v_fy)) * 12 + extract(month from age(p_date, v_fy)))::integer / 3) * 3))::date;
  end if;
  raise exception 'Unknown filing frequency.' using errcode = '22023';
end $$;

-- ── corporations: profile columns ────────────────────────────────────────────────────────────────────
alter table public.corporations
  add column address_line1 text check (address_line1 is null or char_length(address_line1) between 1 and 200),
  add column address_line2 text check (address_line2 is null or char_length(address_line2) between 1 and 200),
  add column city text check (city is null or char_length(city) between 1 and 100),
  add column postal_code text check (postal_code is null or char_length(postal_code) between 1 and 12),
  add column industry text check (industry is null or char_length(industry) between 1 and 120),
  add column website text check (website is null or (char_length(website) between 1 and 200 and website ~* '^https?://')),
  -- Display preference only: the ledger is double-entry and its figures do not change with this value (OQ-27).
  add column reporting_preference text not null default 'accrual' check (reporting_preference in ('accrual', 'cash')),
  add column invoices_other_currencies boolean not null default false,
  add column onboarding_steps jsonb not null default '{}'::jsonb
    check (jsonb_typeof(onboarding_steps) = 'object' and pg_column_size(onboarding_steps) < 2048);

-- Replaces the 2a function with the same behaviour plus the new keys (a function body is not a migration file). The function is
-- owned by nl_definer, so the replacement runs as that role (postgres may SET ROLE to it; LEDGER-LIMITATIONS 1).
set role nl_definer;
create or replace function public.update_corporation_settings(p_corporation_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_legal constant text[] := array['legal_name', 'business_number', 'province', 'incorporation_date',
                                   'fiscal_year_end_month', 'fiscal_year_end_day', 'timezone', 'functional_currency',
                                   'address_line1', 'address_line2', 'city', 'postal_code'];
  v_oper  constant text[] := array['operating_name', 'settings', 'industry', 'website', 'reporting_preference',
                                   'invoices_other_currencies'];
  v_key text;
  v_old public.corporations;
  v_new public.corporations;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key = any (v_legal) then
      perform private.require_corporation_cap(p_corporation_id, 'corporation.legal_settings');
    elsif v_key = any (v_oper) then
      perform private.require_corporation_cap(p_corporation_id, 'corporation.operational_settings');
    else
      raise exception 'Unknown setting: %.', left(v_key, 40) using errcode = '22023';
    end if;
  end loop;

  select * into v_old from public.corporations where id = p_corporation_id for update;
  update public.corporations c set
    legal_name = case when p_patch ? 'legal_name' then btrim(p_patch ->> 'legal_name') else c.legal_name end,
    business_number = case when p_patch ? 'business_number' then nullif(btrim(p_patch ->> 'business_number'), '') else c.business_number end,
    province = case when p_patch ? 'province' then upper(p_patch ->> 'province') else c.province end,
    incorporation_date = case when p_patch ? 'incorporation_date' then (p_patch ->> 'incorporation_date')::date else c.incorporation_date end,
    fiscal_year_end_month = case when p_patch ? 'fiscal_year_end_month' then (p_patch ->> 'fiscal_year_end_month')::smallint else c.fiscal_year_end_month end,
    fiscal_year_end_day = case when p_patch ? 'fiscal_year_end_day' then (p_patch ->> 'fiscal_year_end_day')::smallint else c.fiscal_year_end_day end,
    timezone = case when p_patch ? 'timezone' then p_patch ->> 'timezone' else c.timezone end,
    functional_currency = case when p_patch ? 'functional_currency' then upper(p_patch ->> 'functional_currency') else c.functional_currency end,
    address_line1 = case when p_patch ? 'address_line1' then nullif(btrim(p_patch ->> 'address_line1'), '') else c.address_line1 end,
    address_line2 = case when p_patch ? 'address_line2' then nullif(btrim(p_patch ->> 'address_line2'), '') else c.address_line2 end,
    city = case when p_patch ? 'city' then nullif(btrim(p_patch ->> 'city'), '') else c.city end,
    postal_code = case when p_patch ? 'postal_code' then nullif(btrim(p_patch ->> 'postal_code'), '') else c.postal_code end,
    operating_name = case when p_patch ? 'operating_name' then nullif(btrim(p_patch ->> 'operating_name'), '') else c.operating_name end,
    settings = case when p_patch ? 'settings' then p_patch -> 'settings' else c.settings end,
    industry = case when p_patch ? 'industry' then nullif(btrim(p_patch ->> 'industry'), '') else c.industry end,
    website = case when p_patch ? 'website' then nullif(btrim(p_patch ->> 'website'), '') else c.website end,
    reporting_preference = case when p_patch ? 'reporting_preference' then p_patch ->> 'reporting_preference' else c.reporting_preference end,
    invoices_other_currencies = case when p_patch ? 'invoices_other_currencies' then (p_patch ->> 'invoices_other_currencies')::boolean else c.invoices_other_currencies end
  where c.id = p_corporation_id
  returning * into v_new;

  perform audit.write(v_uid, 'user', v_new.workspace_id, p_corporation_id, 'corporation.updated', 'corporation',
    p_corporation_id::text, private.audit_slim(to_jsonb(v_old) - 'settings' - 'onboarding_steps'),
    private.audit_slim(to_jsonb(v_new) - 'settings' - 'onboarding_steps'),
    jsonb_build_object('keys', (select jsonb_agg(k) from jsonb_object_keys(p_patch) k)));
end $$;
reset role;

-- Onboarding progress: which guided steps are done or skipped. Resumable: the steps are facts about progress only.
create function public.set_onboarding_step(p_corporation_id uuid, p_step text, p_state text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  perform private.require_corporation_cap(p_corporation_id, 'corporation.operational_settings');
  if p_step not in ('profile', 'shareholders', 'tax', 'banks', 'first_client', 'first_contract', 'opening_balances') then
    raise exception 'Unknown onboarding step.' using errcode = '22023';
  end if;
  if p_state not in ('done', 'skipped', 'open') then
    raise exception 'Unknown onboarding state.' using errcode = '22023';
  end if;
  update public.corporations c
     set onboarding_steps = case when p_state = 'open' then c.onboarding_steps - p_step
                                 else c.onboarding_steps || jsonb_build_object(p_step, p_state) end
   where c.id = p_corporation_id;
  perform audit.write(v_uid, 'user', (select workspace_id from public.corporations where id = p_corporation_id),
    p_corporation_id, 'corporation.onboarding_step', 'corporation', p_corporation_id::text, null,
    jsonb_build_object('step', p_step, 'state', p_state));
end $$;

-- ── GST/HST registration history ─────────────────────────────────────────────────────────────────────
create table public.corporation_gst_registrations (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null,
  corporation_id   uuid not null,
  registered       boolean not null,
  gst_hst_number   text check (gst_hst_number ~ '^[0-9]{9}RT[0-9]{4}$'),
  filing_frequency text check (filing_frequency in ('monthly', 'quarterly', 'annual')),
  effective_from   date not null check (effective_from >= date '1991-01-01'),
  effective_to     date,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id),
  check (effective_to is null or effective_to >= effective_from),
  check ((registered and gst_hst_number is not null and filing_frequency is not null)
      or (not registered and gst_hst_number is null and filing_frequency is null)),
  exclude using gist (corporation_id with =, daterange(effective_from, effective_to, '[]') with &&)
);
create index gst_registrations_idx on public.corporation_gst_registrations (corporation_id, effective_from desc);

-- The method (regular or Quick Method) is dated and looked up by DOCUMENT date; it can only change at the start of a reporting
-- period of the registration in force (or on the registration's own first day).
create table public.corporation_gst_methods (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  method         text not null check (method in ('regular', 'quick')),
  effective_from date not null,
  effective_to   date,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id),
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (corporation_id with =, daterange(effective_from, effective_to, '[]') with &&)
);
create index gst_methods_idx on public.corporation_gst_methods (corporation_id, effective_from desc);

create table public.corporation_payroll_settings (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null,
  corporation_id         uuid not null,
  payroll_account_status text not null check (payroll_account_status in ('not_registered', 'registered', 'not_applicable')),
  remitter_type          text check (remitter_type in ('regular', 'quarterly', 'accelerated_1', 'accelerated_2')),
  effective_from         date not null,
  effective_to           date,
  created_by             uuid references auth.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id),
  check (effective_to is null or effective_to >= effective_from),
  check (remitter_type is null or payroll_account_status = 'registered'),
  exclude using gist (corporation_id with =, daterange(effective_from, effective_to, '[]') with &&)
);
create index payroll_settings_idx on public.corporation_payroll_settings (corporation_id, effective_from desc);

-- History writer shared by the three tables: a new row starting after the open one closes it the day before; a row with
-- the same start corrects the open one in place; a start before the open row's start is refused (history is not rewritten).
create function public.set_gst_registration(
  p_corporation_id uuid, p_registered boolean, p_gst_hst_number text, p_filing_frequency text, p_effective_from date
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_corp public.corporations;
  v_open public.corporation_gst_registrations;
  v_id uuid;
begin
  perform private.require_corporation_cap(p_corporation_id, 'corporation.legal_settings');
  select * into v_corp from public.corporations where id = p_corporation_id for update;   -- serialises history writers
  select * into v_open from public.corporation_gst_registrations r
   where r.corporation_id = p_corporation_id and r.effective_to is null;
  if p_effective_from is null then
    raise exception 'Enter the date the registration takes effect.' using errcode = '22023';
  end if;
  if found and p_effective_from < v_open.effective_from then
    raise exception 'The new date must not be before the start of the current registration record (%).', v_open.effective_from
      using errcode = '22023';
  end if;
  if found and p_effective_from = v_open.effective_from then
    update public.corporation_gst_registrations
       set registered = p_registered, gst_hst_number = case when p_registered then upper(btrim(p_gst_hst_number)) end,
           filing_frequency = case when p_registered then p_filing_frequency end, updated_at = now()
     where id = v_open.id returning id into v_id;
  else
    if found then
      update public.corporation_gst_registrations set effective_to = p_effective_from - 1, updated_at = now() where id = v_open.id;
    end if;
    insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency,
                                                      effective_from, created_by)
    values (v_corp.workspace_id, p_corporation_id, p_registered,
            case when p_registered then upper(btrim(p_gst_hst_number)) end,
            case when p_registered then p_filing_frequency end, p_effective_from, v_uid)
    returning id into v_id;
  end if;
  -- a method row cannot outlive the registration it was set under: ending a registration ends its method
  if not p_registered then
    if exists (select 1 from public.corporation_gst_methods m
               where m.corporation_id = p_corporation_id and m.effective_from >= p_effective_from) then
      raise exception 'A GST/HST method starts on or after that date. Correct the method first.' using errcode = '22023';
    end if;
    update public.corporation_gst_methods set effective_to = p_effective_from - 1, updated_at = now()
     where corporation_id = p_corporation_id and effective_to is null and effective_from < p_effective_from;
  end if;
  perform audit.write(v_uid, 'user', v_corp.workspace_id, p_corporation_id, 'corporation.gst_registration_set',
    'corporation', p_corporation_id::text, null,
    jsonb_build_object('registered', p_registered, 'filing_frequency', p_filing_frequency, 'effective_from', p_effective_from));
  return v_id;
end $$;

create function public.set_gst_method(p_corporation_id uuid, p_method text, p_effective_from date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_corp public.corporations;
  v_reg public.corporation_gst_registrations;
  v_open public.corporation_gst_methods;
  v_id uuid;
begin
  perform private.require_corporation_cap(p_corporation_id, 'corporation.legal_settings');
  select * into v_corp from public.corporations where id = p_corporation_id for update;
  if p_effective_from is null then
    raise exception 'Enter the date the method takes effect.' using errcode = '22023';
  end if;
  select * into v_reg from public.corporation_gst_registrations r
   where r.corporation_id = p_corporation_id and r.registered and p_effective_from between r.effective_from and coalesce(r.effective_to, date '9999-12-31');
  if not found then
    raise exception 'The corporation is not registered for GST/HST on that date.' using errcode = '22023';
  end if;
  if p_effective_from <> v_reg.effective_from
     and p_effective_from <> private.gst_period_start(v_reg.filing_frequency, p_effective_from, v_corp.fiscal_year_end_month, v_corp.fiscal_year_end_day) then
    raise exception 'The method can only change on the first day of a reporting period (for %: %).', v_reg.filing_frequency,
      private.gst_period_start(v_reg.filing_frequency, p_effective_from, v_corp.fiscal_year_end_month, v_corp.fiscal_year_end_day)
      using errcode = '22023';
  end if;
  select * into v_open from public.corporation_gst_methods m where m.corporation_id = p_corporation_id and m.effective_to is null;
  if found and p_effective_from < v_open.effective_from then
    raise exception 'The new date must not be before the start of the current method record (%).', v_open.effective_from
      using errcode = '22023';
  end if;
  if found and p_effective_from = v_open.effective_from then
    update public.corporation_gst_methods set method = p_method, updated_at = now() where id = v_open.id returning id into v_id;
  else
    if found then
      update public.corporation_gst_methods set effective_to = p_effective_from - 1, updated_at = now() where id = v_open.id;
    end if;
    insert into public.corporation_gst_methods (workspace_id, corporation_id, method, effective_from, created_by)
    values (v_corp.workspace_id, p_corporation_id, p_method, p_effective_from, v_uid) returning id into v_id;
  end if;
  perform audit.write(v_uid, 'user', v_corp.workspace_id, p_corporation_id, 'corporation.gst_method_set', 'corporation',
    p_corporation_id::text, null, jsonb_build_object('method', p_method, 'effective_from', p_effective_from));
  return v_id;
end $$;

create function public.set_payroll_settings(
  p_corporation_id uuid, p_payroll_account_status text, p_remitter_type text, p_effective_from date
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_corp public.corporations;
  v_open public.corporation_payroll_settings;
  v_id uuid;
begin
  perform private.require_corporation_cap(p_corporation_id, 'corporation.legal_settings');
  select * into v_corp from public.corporations where id = p_corporation_id for update;
  if p_effective_from is null then
    raise exception 'Enter the date the payroll status takes effect.' using errcode = '22023';
  end if;
  select * into v_open from public.corporation_payroll_settings s where s.corporation_id = p_corporation_id and s.effective_to is null;
  if found and p_effective_from < v_open.effective_from then
    raise exception 'The new date must not be before the start of the current payroll record (%).', v_open.effective_from
      using errcode = '22023';
  end if;
  if found and p_effective_from = v_open.effective_from then
    update public.corporation_payroll_settings
       set payroll_account_status = p_payroll_account_status, remitter_type = p_remitter_type, updated_at = now()
     where id = v_open.id returning id into v_id;
  else
    if found then
      update public.corporation_payroll_settings set effective_to = p_effective_from - 1, updated_at = now() where id = v_open.id;
    end if;
    insert into public.corporation_payroll_settings (workspace_id, corporation_id, payroll_account_status, remitter_type,
                                                     effective_from, created_by)
    values (v_corp.workspace_id, p_corporation_id, p_payroll_account_status, p_remitter_type, p_effective_from, v_uid)
    returning id into v_id;
  end if;
  perform audit.write(v_uid, 'user', v_corp.workspace_id, p_corporation_id, 'corporation.payroll_settings_set', 'corporation',
    p_corporation_id::text, null,
    jsonb_build_object('payroll_account_status', p_payroll_account_status, 'effective_from', p_effective_from));
  return v_id;
end $$;

-- ── bank and card accounts: records only (never a full account number) ───────────────────────────────
create table public.bank_accounts (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  name           text not null check (char_length(name) between 1 and 100),
  account_type   text not null check (account_type in ('chequing', 'savings', 'credit_card', 'line_of_credit', 'other')),
  institution    text check (institution is null or char_length(institution) between 1 and 100),
  last_four      text check (last_four ~ '^[0-9]{4}$'),
  currency       text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  status         text not null default 'active' check (status in ('active', 'archived')),
  created_by     uuid references auth.users (id) on delete set null,
  updated_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id)
);
create unique index bank_accounts_name_idx on public.bank_accounts (corporation_id, lower(name));

-- ── shareholders and their dated holdings ────────────────────────────────────────────────────────────
-- A shareholder is an identity; holdings are dated rows (a percentage change adds a row, the identity continues). The one
-- shareholder-loan ledger account is created by the Phase 4 workflow, and `employee_id` arrives with the Phase 5 employees.
create table public.shareholders (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  name           text not null check (char_length(name) between 1 and 200),
  status         text not null default 'active' check (status in ('active', 'archived')),
  created_by     uuid references auth.users (id) on delete set null,
  updated_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id)
);
create unique index shareholders_name_idx on public.shareholders (corporation_id, lower(name));

create table public.shareholdings (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null,
  corporation_id       uuid not null,
  shareholder_id       uuid not null,
  share_class          text not null check (char_length(share_class) between 1 and 60),
  class_is_voting      boolean not null default true,
  ownership_percentage numeric(7,4) not null check (ownership_percentage > 0 and ownership_percentage <= 100),
  effective_from       date not null,
  effective_to         date,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, shareholder_id) references public.shareholders (corporation_id, id),
  unique (corporation_id, id),
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (corporation_id with =, shareholder_id with =, lower(share_class) with =,
                      daterange(effective_from, effective_to, '[]') with &&)
);
create index shareholdings_shareholder_idx on public.shareholdings (corporation_id, shareholder_id, effective_from desc);

-- A new holding for (shareholder, class): closes the open holding of the same class the day before; the same start date corrects it.
create function public.set_shareholding(
  p_corporation_id uuid, p_shareholder_id uuid, p_share_class text, p_class_is_voting boolean,
  p_ownership_percentage numeric, p_effective_from date
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_sh public.shareholders;
  v_open public.shareholdings;
  v_id uuid;
begin
  perform private.require_corporation_cap(p_corporation_id, 'shareholder.write');
  perform 1 from public.corporations c where c.id = p_corporation_id for update;   -- serialises history writers
  select * into v_sh from public.shareholders s where s.id = p_shareholder_id and s.corporation_id = p_corporation_id;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if p_effective_from is null then
    raise exception 'Enter the date the holding takes effect.' using errcode = '22023';
  end if;
  select * into v_open from public.shareholdings h
   where h.shareholder_id = p_shareholder_id and lower(h.share_class) = lower(btrim(p_share_class)) and h.effective_to is null;
  if found and p_effective_from < v_open.effective_from then
    raise exception 'The new date must not be before the start of the current holding (%).', v_open.effective_from using errcode = '22023';
  end if;
  if found and p_effective_from = v_open.effective_from then
    update public.shareholdings set ownership_percentage = p_ownership_percentage, class_is_voting = p_class_is_voting,
           share_class = btrim(p_share_class), updated_at = now()
     where id = v_open.id returning id into v_id;
  else
    if found then
      update public.shareholdings set effective_to = p_effective_from - 1, updated_at = now() where id = v_open.id;
    end if;
    insert into public.shareholdings (workspace_id, corporation_id, shareholder_id, share_class, class_is_voting,
                                      ownership_percentage, effective_from, created_by)
    values (v_sh.workspace_id, p_corporation_id, p_shareholder_id, btrim(p_share_class), p_class_is_voting,
            p_ownership_percentage, p_effective_from, v_uid) returning id into v_id;
  end if;
  perform audit.write(v_uid, 'user', v_sh.workspace_id, p_corporation_id, 'shareholding.set', 'shareholding', v_id::text, null,
    jsonb_build_object('shareholder_id', p_shareholder_id, 'share_class', btrim(p_share_class),
                       'ownership_percentage', p_ownership_percentage, 'effective_from', p_effective_from));
  return v_id;
end $$;

-- The ledger dimension finally has its parent: a posted line can only name a shareholder of the same corporation.
alter table ledger.journal_lines
  add constraint journal_lines_shareholder_fk foreign key (corporation_id, shareholder_id)
  references public.shareholders (corporation_id, id);

-- ── triggers ─────────────────────────────────────────────────────────────────────────────────────────
-- CREATE TRIGGER needs EXECUTE on the trigger function for the creating role (postgres); the definer-owned ones are granted
-- once here (the same grant the period guard needed in 2b).
set role nl_definer;
grant execute on function private.set_workspace_from_corporation() to postgres;
reset role;
grant execute on function private.audit_row(), private.stamp_actor(), private.guard_archive() to postgres;
-- workspace_id is overwritten from the corporation; tenant columns are immutable; actor and audit are stamped by the database.
do $$
declare t record;
begin
  for t in select * from (values
      ('bank_accounts', 'bank_account'), ('shareholders', 'shareholder')) v(tbl, entity)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_b_guard_tenant before update on public.%1$s for each row execute function private.reject_tenant_column_change()', t.tbl);
    execute format('create trigger %1$s_c_stamp before insert or update on public.%1$s for each row execute function private.stamp_actor()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
  end loop;
  -- history tables are written by definer functions only: tenant guard on workspace, immutability of tenant columns
  for t in select unnest(array['corporation_gst_registrations', 'corporation_gst_methods', 'corporation_payroll_settings', 'shareholdings']) tbl
  loop
    execute format('create trigger %1$s_guard_tenant before update on public.%1$s for each row execute function private.reject_tenant_column_change()', t.tbl);
  end loop;
end $$;

-- ── privileges and row level security ────────────────────────────────────────────────────────────────
grant select on public.corporation_gst_registrations, public.corporation_gst_methods, public.corporation_payroll_settings,
  public.bank_accounts, public.shareholders, public.shareholdings to authenticated;
grant insert (corporation_id, name, account_type, institution, last_four, currency, status),
      update (name, account_type, institution, last_four, currency, status) on public.bank_accounts to authenticated;
grant insert (corporation_id, name, status), update (name, status) on public.shareholders to authenticated;

grant select, insert, update on public.corporation_gst_registrations, public.corporation_gst_methods,
  public.corporation_payroll_settings, public.shareholdings to nl_definer;
grant select on public.bank_accounts, public.shareholders to nl_definer;

alter table public.corporation_gst_registrations enable row level security;
alter table public.corporation_gst_methods       enable row level security;
alter table public.corporation_payroll_settings  enable row level security;
alter table public.bank_accounts                 enable row level security;
alter table public.shareholders                  enable row level security;
alter table public.shareholdings                 enable row level security;
alter table public.corporation_gst_registrations force row level security;
alter table public.corporation_gst_methods       force row level security;
alter table public.corporation_payroll_settings  force row level security;
alter table public.bank_accounts                 force row level security;
alter table public.shareholders                  force row level security;
alter table public.shareholdings                 force row level security;

create policy gst_registrations_definer on public.corporation_gst_registrations for all to nl_definer using (true) with check (true);
create policy gst_methods_definer on public.corporation_gst_methods for all to nl_definer using (true) with check (true);
create policy payroll_settings_definer on public.corporation_payroll_settings for all to nl_definer using (true) with check (true);
create policy shareholdings_definer on public.shareholdings for all to nl_definer using (true) with check (true);
create policy bank_accounts_definer on public.bank_accounts for select to nl_definer using (true);
create policy shareholders_definer on public.shareholders for select to nl_definer using (true);

-- corporation-level settings are readable by every member of the corporation
create policy gst_registrations_select on public.corporation_gst_registrations for select to authenticated
  using (corporation_id = any (((select private.corporations_with('corporation.read')))::uuid[]));
create policy gst_methods_select on public.corporation_gst_methods for select to authenticated
  using (corporation_id = any (((select private.corporations_with('corporation.read')))::uuid[]));
create policy payroll_settings_select on public.corporation_payroll_settings for select to authenticated
  using (corporation_id = any (((select private.corporations_with('corporation.read')))::uuid[]));

create policy bank_accounts_select on public.bank_accounts for select to authenticated
  using (corporation_id = any (((select private.corporations_with('bank_account.read')))::uuid[]));
create policy bank_accounts_insert on public.bank_accounts for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('bank_account.write')))::uuid[]));
create policy bank_accounts_update on public.bank_accounts for update to authenticated
  using (corporation_id = any (((select private.corporations_with('bank_account.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('bank_account.write')))::uuid[]));

create policy shareholders_select on public.shareholders for select to authenticated
  using (corporation_id = any (((select private.corporations_with('shareholder.read')))::uuid[]));
create policy shareholders_insert on public.shareholders for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('shareholder.write')))::uuid[]));
create policy shareholders_update on public.shareholders for update to authenticated
  using (corporation_id = any (((select private.corporations_with('shareholder.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('shareholder.write')))::uuid[]));
create policy shareholdings_select on public.shareholdings for select to authenticated
  using (corporation_id = any (((select private.corporations_with('shareholder.read')))::uuid[]));

-- user-callable functions
grant execute on function
  public.update_corporation_settings(uuid, jsonb), public.set_onboarding_step(uuid, text, text),
  public.set_gst_registration(uuid, boolean, text, text, date), public.set_gst_method(uuid, text, date),
  public.set_payroll_settings(uuid, text, text, date),
  public.set_shareholding(uuid, uuid, text, boolean, numeric, date)
  to authenticated;
grant execute on function private.audit_slim(jsonb), private.year_end_in(integer, integer, integer),
  private.fiscal_year_start_for(date, integer, integer), private.gst_period_start(text, date, integer, integer) to nl_definer;

insert into ref.table_classes (table_name, class) values
  ('public.corporation_gst_registrations', 'tenant_business'),
  ('public.corporation_gst_methods', 'tenant_business'),
  ('public.corporation_payroll_settings', 'tenant_business'),
  ('public.bank_accounts', 'tenant_business'),
  ('public.shareholders', 'tenant_business'),
  ('public.shareholdings', 'tenant_business');

-- ── ownership: every definer function belongs to nl_definer ──────────────────────────────────────────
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
