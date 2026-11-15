-- Phase 5 / 3: payroll recordkeeping (employees, profiles, runs, items, remittances) and dividends.
-- Design: ACCOUNTING-MODEL R11a-c, R12a-c with the Review 20 change that employee "other deductions" and employer benefits are
-- NOT CRA money and go to accrued liabilities (so 2410 + 2420 reconcile to what is remitted to the CRA); DECISIONS D-104 onward.
-- NO payroll calculation exists here: every amount is entered by a person. No SIN is stored.

grant create on schema private, public, workflow, ledger to nl_workflow;

-- ── employees and dated payroll profiles ────────────────────────────────────────────────────────────────────────────────
create table public.employees (
  id                       uuid primary key default gen_random_uuid(),
  workspace_id             uuid not null,
  corporation_id           uuid not null,
  full_name                text not null check (char_length(btrim(full_name)) between 1 and 200),
  email                    text check (email is null or (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  employment_type          text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'casual', 'other')),
  role_title               text check (role_title is null or char_length(role_title) <= 120),
  province_of_employment   text not null check (province_of_employment in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  pay_frequency            text not null default 'monthly' check (pay_frequency in ('weekly', 'biweekly', 'semi_monthly', 'monthly', 'other')),
  compensation_arrangement text not null default 'salary' check (compensation_arrangement in ('salary', 'hourly', 'other')),
  start_date               date check (start_date is null or start_date >= date '1950-01-01'),
  end_date                 date,
  shareholder_id           uuid,
  status                   text not null default 'active' check (status in ('active', 'archived')),
  notes                    text check (notes is null or char_length(notes) <= 2000),
  created_by               uuid references auth.users (id) on delete set null,
  updated_by               uuid references auth.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, shareholder_id) references public.shareholders (corporation_id, id),
  unique (corporation_id, id),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create unique index employees_shareholder_idx on public.employees (corporation_id, shareholder_id) where shareholder_id is not null;
create index employees_list_idx on public.employees (corporation_id, status, lower(full_name));

create table public.payroll_profiles (
  id                       uuid primary key default gen_random_uuid(),
  workspace_id             uuid not null,
  corporation_id           uuid not null,
  employee_id              uuid not null,
  effective_from           date not null,
  effective_to             date,
  annual_salary            numeric(19,2) check (annual_salary is null or annual_salary >= 0),
  hourly_rate              numeric(19,4) check (hourly_rate is null or hourly_rate >= 0),
  ownership_percentage     numeric(7,4) check (ownership_percentage is null or ownership_percentage between 0 and 100),
  -- A reviewable field: nothing is assumed for a shareholder either way (spec 13.4).
  ei_eligibility_status    text not null default 'unreviewed' check (ei_eligibility_status in ('unreviewed', 'insurable', 'not_insurable')),
  ei_review_reason         text check (ei_review_reason is null or char_length(ei_review_reason) between 5 and 1000),
  ei_reviewed_by           uuid references auth.users (id) on delete set null,
  ei_reviewed_at           timestamptz,
  created_by               uuid references auth.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, employee_id) references public.employees (corporation_id, id),
  unique (corporation_id, id),
  check (effective_to is null or effective_to >= effective_from),
  check (ei_eligibility_status = 'unreviewed' or ei_review_reason is not null),
  exclude using gist (corporation_id with =, employee_id with =, daterange(effective_from, effective_to, '[]') with &&)
);
create index payroll_profiles_idx on public.payroll_profiles (corporation_id, employee_id, effective_from desc);

-- ── payroll runs ───────────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.payroll_runs (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null,
  corporation_id      uuid not null,
  pay_period_start    date not null check (pay_period_start >= date '2000-01-01'),
  pay_period_end      date not null,
  payment_date        date not null check (payment_date between date '2000-01-01' and date '2100-12-31'),
  tax_year            integer generated always as (extract(year from payment_date)::integer) stored,   -- CRA: the year of PAYMENT
  status              text not null default 'draft' check (status in ('draft', 'reviewed', 'approved', 'paid', 'reversed')),
  notes               text check (notes is null or char_length(notes) <= 2000),
  reviewed_by         uuid references auth.users (id) on delete set null,
  reviewed_at         timestamptz,
  approved_by         uuid references auth.users (id) on delete set null,
  approved_at         timestamptz,
  approve_entry_id    uuid,
  paid_on             date,
  settlement_method   text check (settlement_method in ('bank_account', 'shareholder_loan')),
  paid_bank_account_id uuid,
  pay_entry_id        uuid,
  reversed_on         date,
  reverse_reason      text check (reverse_reason is null or char_length(reverse_reason) between 5 and 500),
  reverse_approve_entry_id uuid,
  reverse_pay_entry_id uuid,
  client_request_id   uuid,
  row_version         bigint not null default 1,
  created_by          uuid references auth.users (id) on delete set null,
  updated_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, paid_bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  check (pay_period_end >= pay_period_start),
  check ((settlement_method = 'bank_account') = (paid_bank_account_id is not null) or settlement_method is null and paid_bank_account_id is null)
);
create unique index payroll_runs_request_idx on public.payroll_runs (corporation_id, client_request_id) where client_request_id is not null;
create index payroll_runs_list_idx on public.payroll_runs (corporation_id, payment_date desc);

create table public.payroll_run_items (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  payroll_run_id    uuid not null,
  employee_id       uuid not null,
  gross_wages       numeric(19,2) not null check (gross_wages >= 0),
  federal_tax       numeric(19,2) not null default 0 check (federal_tax >= 0),
  provincial_tax    numeric(19,2) not null default 0 check (provincial_tax >= 0),
  cpp               numeric(19,2) not null default 0 check (cpp >= 0),
  cpp2              numeric(19,2) not null default 0 check (cpp2 >= 0),
  ei                numeric(19,2) not null default 0 check (ei >= 0),
  other_deductions  numeric(19,2) not null default 0 check (other_deductions >= 0),
  net_pay           numeric(19,2) not null check (net_pay >= 0),
  employer_cpp      numeric(19,2) not null default 0 check (employer_cpp >= 0),
  employer_ei       numeric(19,2) not null default 0 check (employer_ei >= 0),
  employer_benefits numeric(19,2) not null default 0 check (employer_benefits >= 0),
  calculation_version text not null default 'manual_entry' check (calculation_version = 'manual_entry'),   -- no calculator exists
  notes             text check (notes is null or char_length(notes) <= 500),
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, payroll_run_id) references public.payroll_runs (corporation_id, id),
  foreign key (corporation_id, employee_id) references public.employees (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, payroll_run_id, employee_id)
);

create table public.payroll_remittances (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  corporation_id     uuid not null,
  window_start       date not null,     -- the pay dates being remitted (a month, a quarter or half a month)
  window_end         date not null,
  payment_date       date not null check (payment_date between date '2000-01-01' and date '2100-12-31'),
  bank_account_id    uuid not null,
  deductions_amount  numeric(19,2) not null check (deductions_amount >= 0),
  employer_amount    numeric(19,2) not null check (employer_amount >= 0),
  reference          text check (reference is null or char_length(reference) <= 100),
  entry_id           uuid,
  client_request_id  uuid not null,
  created_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id),
  check (window_end >= window_start),
  check (deductions_amount + employer_amount > 0)
);

-- ── dividends (never an expense, never payroll) ───────────────────────────────────────────────────────────────────────────
create table public.dividend_distributions (
  id                       uuid primary key default gen_random_uuid(),
  workspace_id             uuid not null,
  corporation_id           uuid not null,
  shareholder_id           uuid not null,
  declaration_date         date not null check (declaration_date between date '2000-01-01' and date '2100-12-31'),
  payment_date             date not null check (payment_date between date '2000-01-01' and date '2100-12-31'),
  dividend_type            text not null check (dividend_type in ('eligible', 'non_eligible')),
  gross_amount             numeric(19,2) not null check (gross_amount > 0),
  tax_year                 integer not null,
  payment_reference        text check (payment_reference is null or char_length(payment_reference) <= 100),
  supporting_document_id   uuid,
  t5_status                text not null default 'not_started' check (t5_status in ('not_started', 'in_preparation', 'filed', 'not_required')),
  notes                    text check (notes is null or char_length(notes) <= 2000),
  status                   text not null default 'declared' check (status in ('declared', 'paid', 'cancelled')),
  settlement_method        text check (settlement_method in ('bank_account', 'shareholder_loan')),
  settlement_bank_account_id uuid,
  declare_entry_id         uuid,
  settle_entry_id          uuid,
  cancel_reason            text check (cancel_reason is null or char_length(cancel_reason) between 5 and 500),
  cancelled_on             date,
  cancel_declare_entry_id  uuid,
  cancel_settle_entry_id   uuid,
  client_request_id        uuid,
  created_by               uuid references auth.users (id) on delete set null,
  updated_by               uuid references auth.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, shareholder_id) references public.shareholders (corporation_id, id),
  foreign key (corporation_id, supporting_document_id) references public.documents (corporation_id, id),
  foreign key (corporation_id, settlement_bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  check (payment_date >= declaration_date),
  check ((settlement_method = 'bank_account') = (settlement_bank_account_id is not null) or settlement_method is null and settlement_bank_account_id is null),
  check ((status = 'declared') = (settlement_method is null) or status = 'cancelled')
);
create unique index dividends_request_idx on public.dividend_distributions (corporation_id, client_request_id) where client_request_id is not null;
create index dividends_list_idx on public.dividend_distributions (corporation_id, declaration_date desc);
create index dividends_shareholder_idx on public.dividend_distributions (corporation_id, shareholder_id, tax_year);

-- ── guards ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Items can change only while the run is a draft or reviewed; a run's core fields are frozen once approved.
create function private.payroll_item_guard() returns trigger
language plpgsql set search_path = '' as $$
declare v_status text; v_corp uuid := coalesce(new.corporation_id, old.corporation_id); v_run uuid := coalesce(new.payroll_run_id, old.payroll_run_id);
begin
  select r.status into v_status from public.payroll_runs r where r.corporation_id = v_corp and r.id = v_run;
  if v_status is null then return coalesce(new, old); end if;   -- the run is being deleted with its items
  if v_status not in ('draft', 'reviewed') then
    raise exception 'The lines of an approved payroll run cannot be changed. Reverse the run and enter a new one.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create function private.payroll_run_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Only a draft payroll run can be deleted.' using errcode = '42501'; end if;
    return old;
  end if;
  new.row_version := old.row_version + 1;
  if old.status in ('draft', 'reviewed') then return new; end if;
  if (to_jsonb(new) - 'status' - 'notes' - 'paid_on' - 'settlement_method' - 'paid_bank_account_id' - 'pay_entry_id' - 'reversed_on' - 'reverse_reason'
      - 'reverse_approve_entry_id' - 'reverse_pay_entry_id' - 'row_version' - 'updated_at' - 'updated_by' - 'tax_year')
     is distinct from
     (to_jsonb(old) - 'status' - 'notes' - 'paid_on' - 'settlement_method' - 'paid_bank_account_id' - 'pay_entry_id' - 'reversed_on' - 'reverse_reason'
      - 'reverse_approve_entry_id' - 'reverse_pay_entry_id' - 'row_version' - 'updated_at' - 'updated_by' - 'tax_year') then
    raise exception 'An approved payroll run cannot be edited. Reverse it and enter a new one.' using errcode = '42501';
  end if;
  if old.status = 'reversed' then raise exception 'A reversed payroll run cannot change.' using errcode = '42501'; end if;
  return new;
end $$;
create function private.dividend_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'A dividend record cannot be deleted. Cancel it instead.' using errcode = '42501'; end if;
  if old.status = 'cancelled' then raise exception 'A cancelled dividend cannot change.' using errcode = '42501'; end if;
  if old.status = 'paid' and (to_jsonb(new) - 'status' - 't5_status' - 'notes' - 'supporting_document_id' - 'payment_reference' - 'cancel_reason'
      - 'cancelled_on' - 'cancel_declare_entry_id' - 'cancel_settle_entry_id' - 'updated_at' - 'updated_by')
     is distinct from (to_jsonb(old) - 'status' - 't5_status' - 'notes' - 'supporting_document_id' - 'payment_reference' - 'cancel_reason'
      - 'cancelled_on' - 'cancel_declare_entry_id' - 'cancel_settle_entry_id' - 'updated_at' - 'updated_by') then
    raise exception 'A paid dividend cannot be edited. Cancel it and record a new one.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.payroll_item_guard(), private.payroll_run_freeze(), private.dividend_freeze() to postgres;

do $$
declare t record;
begin
  for t in select * from (values ('employees', 'employee', 'payroll.read'), ('payroll_profiles', 'payroll_profile', 'payroll.read'),
      ('payroll_runs', 'payroll_run', 'payroll.read'), ('payroll_run_items', 'payroll_run_item', 'payroll.read'),
      ('payroll_remittances', 'payroll_remittance', 'payroll.read'), ('dividend_distributions', 'dividend', 'dividend.read')) v(tbl, entity, cap)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_x_workflow_only before insert or update or delete on public.%1$s for each row execute function private.guard_workflow_only()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('alter table public.%I force row level security', t.tbl);
    execute format('grant select on public.%I to authenticated', t.tbl);
    execute format('grant select, insert, update, delete on public.%I to nl_workflow', t.tbl);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (corporation_id = any (((select private.corporations_with(%2$L)))::uuid[]))', t.tbl, t.cap);
    execute format('create policy %1$s_workflow on public.%1$I for all to nl_workflow using (true) with check (true)', t.tbl);
  end loop;
end $$;
create trigger employees_c_stamp before insert or update on public.employees for each row execute function private.stamp_actor();
create trigger payroll_runs_c_stamp before insert or update on public.payroll_runs for each row execute function private.stamp_actor();
create trigger dividends_c_stamp before insert or update on public.dividend_distributions for each row execute function private.stamp_actor();
create trigger payroll_runs_e_freeze before update or delete on public.payroll_runs for each row execute function private.payroll_run_freeze();
create trigger payroll_run_items_e_guard before insert or update or delete on public.payroll_run_items for each row execute function private.payroll_item_guard();
create trigger dividend_distributions_e_freeze before update or delete on public.dividend_distributions for each row execute function private.dividend_freeze();
create trigger payroll_remittances_y_freeze before update or delete on public.payroll_remittances for each row execute function private.freeze_posted_row();
create trigger payroll_runs_g_period before insert or update on public.payroll_runs
  for each row execute function private.guard_period_locked('payment_date', 'payment_date', 'status');
create trigger payroll_remittances_g_period before insert or update on public.payroll_remittances
  for each row execute function private.guard_period_locked('payment_date', 'payment_date', 'deductions_amount', 'employer_amount');
create trigger dividends_g_period before insert or update on public.dividend_distributions
  for each row execute function private.guard_period_locked('declaration_date', 'declaration_date', 'gross_amount', 'shareholder_id', 'status');
insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.employees', 'workflow_only', null), ('public.payroll_profiles', 'workflow_only', null), ('public.payroll_runs', 'workflow_only', 'payment_date'),
  ('public.payroll_run_items', 'workflow_only', null), ('public.payroll_remittances', 'workflow_only', 'payment_date'),
  ('public.dividend_distributions', 'workflow_only', 'declaration_date');
grant select on public.documents to nl_workflow;

-- ── read models ───────────────────────────────────────────────────────────────────────────────────────────────────────────
create view public.payroll_run_totals with (security_invoker = true) as
  select r.corporation_id, r.id as payroll_run_id,
         count(i.id)::int as item_count,
         coalesce(sum(i.gross_wages), 0)::text as total_gross,
         coalesce(sum(i.federal_tax + i.provincial_tax + i.cpp + i.cpp2 + i.ei + i.other_deductions), 0)::text as total_deductions,
         coalesce(sum(i.net_pay), 0)::text as total_net,
         coalesce(sum(i.employer_cpp + i.employer_ei + i.employer_benefits), 0)::text as total_employer_cost,
         coalesce(sum(i.gross_wages + i.employer_cpp + i.employer_ei + i.employer_benefits), 0)::text as total_payroll_cost,
         coalesce(sum(i.federal_tax + i.provincial_tax + i.cpp + i.cpp2 + i.ei), 0)::text as remittable_deductions,
         coalesce(sum(i.employer_cpp + i.employer_ei), 0)::text as remittable_employer
    from public.payroll_runs r left join public.payroll_run_items i on i.corporation_id = r.corporation_id and i.payroll_run_id = r.id
   group by r.corporation_id, r.id;
create view public.payroll_ytd with (security_invoker = true) as
  select i.corporation_id, i.employee_id, e.full_name, r.tax_year,
         sum(i.gross_wages)::text as gross_wages, sum(i.federal_tax)::text as federal_tax, sum(i.provincial_tax)::text as provincial_tax,
         sum(i.cpp)::text as cpp, sum(i.cpp2)::text as cpp2, sum(i.ei)::text as ei, sum(i.other_deductions)::text as other_deductions,
         sum(i.net_pay)::text as net_pay, sum(i.employer_cpp)::text as employer_cpp, sum(i.employer_ei)::text as employer_ei,
         sum(i.employer_benefits)::text as employer_benefits, count(distinct r.id)::int as runs
    from public.payroll_run_items i
    join public.payroll_runs r on r.corporation_id = i.corporation_id and r.id = i.payroll_run_id and r.status in ('approved', 'paid')
    join public.employees e on e.corporation_id = i.corporation_id and e.id = i.employee_id
   group by i.corporation_id, i.employee_id, e.full_name, r.tax_year;
grant select on public.payroll_run_totals, public.payroll_ytd to authenticated;
grant select on public.payroll_run_totals to nl_workflow;

-- ═══════════════════════════ workflows ═══════════════════════════════════════════════════════════════════════════════════════
create function workflow.save_employee(p_actor_user_id uuid, p_corporation_id uuid, p_employee_id uuid, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid := p_employee_id; v_key text;
  v_allowed text[] := array['full_name','email','employment_type','role_title','province_of_employment','pay_frequency','compensation_arrangement',
    'start_date','end_date','shareholder_id','status','notes'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  if v_id is null then
    insert into public.employees (workspace_id, corporation_id, full_name, email, employment_type, role_title, province_of_employment, pay_frequency,
      compensation_arrangement, start_date, end_date, shareholder_id, status, notes)
    values (v_ws, p_corporation_id, p_payload ->> 'full_name', nullif(p_payload ->> 'email', ''), coalesce(p_payload ->> 'employment_type', 'full_time'),
      nullif(p_payload ->> 'role_title', ''), p_payload ->> 'province_of_employment', coalesce(p_payload ->> 'pay_frequency', 'monthly'),
      coalesce(p_payload ->> 'compensation_arrangement', 'salary'), nullif(p_payload ->> 'start_date', '')::date, nullif(p_payload ->> 'end_date', '')::date,
      nullif(p_payload ->> 'shareholder_id', '')::uuid, coalesce(p_payload ->> 'status', 'active'), nullif(p_payload ->> 'notes', ''))
    returning id into v_id;
  else
    update public.employees set full_name = p_payload ->> 'full_name', email = nullif(p_payload ->> 'email', ''),
      employment_type = coalesce(p_payload ->> 'employment_type', 'full_time'), role_title = nullif(p_payload ->> 'role_title', ''),
      province_of_employment = p_payload ->> 'province_of_employment', pay_frequency = coalesce(p_payload ->> 'pay_frequency', 'monthly'),
      compensation_arrangement = coalesce(p_payload ->> 'compensation_arrangement', 'salary'), start_date = nullif(p_payload ->> 'start_date', '')::date,
      end_date = nullif(p_payload ->> 'end_date', '')::date, shareholder_id = nullif(p_payload ->> 'shareholder_id', '')::uuid,
      status = coalesce(p_payload ->> 'status', 'active'), notes = nullif(p_payload ->> 'notes', '')
     where corporation_id = p_corporation_id and id = v_id;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

-- A new profile closes the open one the day before; the same start date corrects it; an earlier start is refused.
create function workflow.save_payroll_profile(p_actor_user_id uuid, p_corporation_id uuid, p_employee_id uuid, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_open public.payroll_profiles; v_id uuid; v_from date := (p_payload ->> 'effective_from')::date; v_key text;
  v_status text := coalesce(p_payload ->> 'ei_eligibility_status', 'unreviewed'); v_reason text := nullif(btrim(coalesce(p_payload ->> 'ei_review_reason', '')), '');
  v_allowed text[] := array['effective_from','annual_salary','hourly_rate','ownership_percentage','ei_eligibility_status','ei_review_reason'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  perform 1 from public.employees e where e.corporation_id = p_corporation_id and e.id = p_employee_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_from is null then raise exception 'Enter the date the profile takes effect.' using errcode = '22023'; end if;
  if v_status not in ('unreviewed', 'insurable', 'not_insurable') then raise exception 'Invalid EI review status.' using errcode = '22023'; end if;
  if v_status <> 'unreviewed' and (v_reason is null or char_length(v_reason) < 5) then
    raise exception 'Give the reason for the EI decision (at least 5 characters). Nothing is assumed either way.' using errcode = '22023';
  end if;
  select * into v_open from public.payroll_profiles x where x.corporation_id = p_corporation_id and x.employee_id = p_employee_id and x.effective_to is null;
  if found and v_from < v_open.effective_from then
    raise exception 'The new date must not be before the start of the current profile (%).', v_open.effective_from using errcode = '22023';
  end if;
  if found and v_from = v_open.effective_from then
    update public.payroll_profiles set annual_salary = nullif(p_payload ->> 'annual_salary', '')::numeric, hourly_rate = nullif(p_payload ->> 'hourly_rate', '')::numeric,
      ownership_percentage = nullif(p_payload ->> 'ownership_percentage', '')::numeric, ei_eligibility_status = v_status, ei_review_reason = v_reason,
      ei_reviewed_by = case when v_status = 'unreviewed' then null else p_actor_user_id end,
      ei_reviewed_at = case when v_status = 'unreviewed' then null else pg_catalog.now() end, updated_at = pg_catalog.now()
     where id = v_open.id returning id into v_id;
  else
    if found then update public.payroll_profiles set effective_to = v_from - 1, updated_at = pg_catalog.now() where id = v_open.id; end if;
    insert into public.payroll_profiles (workspace_id, corporation_id, employee_id, effective_from, annual_salary, hourly_rate, ownership_percentage,
      ei_eligibility_status, ei_review_reason, ei_reviewed_by, ei_reviewed_at, created_by)
    values (v_ws, p_corporation_id, p_employee_id, v_from, nullif(p_payload ->> 'annual_salary', '')::numeric, nullif(p_payload ->> 'hourly_rate', '')::numeric,
      nullif(p_payload ->> 'ownership_percentage', '')::numeric, v_status, v_reason, case when v_status = 'unreviewed' then null else p_actor_user_id end,
      case when v_status = 'unreviewed' then null else pg_catalog.now() end, p_actor_user_id) returning id into v_id;
  end if;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payroll_profile.saved', 'payroll_profile', v_id::text, null,
    pg_catalog.jsonb_build_object('employee_id', p_employee_id, 'effective_from', v_from, 'ei_eligibility_status', v_status));
  return v_id;
end $$;

-- The Accountant's review of the EI question (the matrix gives Accountants payroll.review, not payroll.write).
create function workflow.review_employee_ei(p_actor_user_id uuid, p_corporation_id uuid, p_employee_id uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_open public.payroll_profiles;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.review') g;
  if p_status not in ('insurable', 'not_insurable') or p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Choose insurable or not insurable and give a reason of at least 5 characters.' using errcode = '22023';
  end if;
  select * into v_open from public.payroll_profiles x where x.corporation_id = p_corporation_id and x.employee_id = p_employee_id and x.effective_to is null for update;
  if not found then raise exception 'Save a payroll profile for this employee first.' using errcode = '22023'; end if;
  update public.payroll_profiles set ei_eligibility_status = p_status, ei_review_reason = btrim(p_reason), ei_reviewed_by = p_actor_user_id,
      ei_reviewed_at = pg_catalog.now(), updated_at = pg_catalog.now() where id = v_open.id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payroll_profile.ei_reviewed', 'payroll_profile', v_open.id::text,
    pg_catalog.jsonb_build_object('ei_eligibility_status', v_open.ei_eligibility_status), pg_catalog.jsonb_build_object('ei_eligibility_status', p_status, 'reason', btrim(p_reason)));
end $$;

-- Draft or reviewed run: header plus ALL items replaced in one call. Editing a reviewed run puts it back to draft.
create function workflow.save_payroll_run(p_actor_user_id uuid, p_corporation_id uuid, p_run_id uuid, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid := p_run_id; v_run public.payroll_runs; v_key text; v_item jsonb; v_n integer := 0;
  v_allowed text[] := array['pay_period_start','pay_period_end','payment_date','notes','items','client_request_id','expected_row_version'];
  v_item_allowed text[] := array['employee_id','gross_wages','federal_tax','provincial_tax','cpp','cpp2','ei','other_deductions','net_pay','employer_cpp','employer_ei','employer_benefits','notes'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  if pg_catalog.jsonb_typeof(p_payload -> 'items') <> 'array' or pg_catalog.jsonb_array_length(p_payload -> 'items') not between 1 and 200 then
    raise exception 'Add at least one employee line.' using errcode = '22023';
  end if;
  if v_id is null then
    select r.id into v_id from public.payroll_runs r where r.corporation_id = p_corporation_id and r.client_request_id = nullif(p_payload ->> 'client_request_id', '')::uuid;
    if found then return v_id; end if;
    insert into public.payroll_runs (workspace_id, corporation_id, pay_period_start, pay_period_end, payment_date, notes, client_request_id)
    values (v_ws, p_corporation_id, (p_payload ->> 'pay_period_start')::date, (p_payload ->> 'pay_period_end')::date, (p_payload ->> 'payment_date')::date,
      nullif(p_payload ->> 'notes', ''), nullif(p_payload ->> 'client_request_id', '')::uuid) returning id into v_id;
  else
    select * into v_run from public.payroll_runs r where r.corporation_id = p_corporation_id and r.id = v_id for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    if v_run.status not in ('draft', 'reviewed') then raise exception 'Only a draft or reviewed payroll run can be edited.' using errcode = '42501'; end if;
    if p_payload ->> 'expected_row_version' is not null and (p_payload ->> 'expected_row_version')::bigint <> v_run.row_version then
      raise exception 'This payroll run was changed by someone else. Reload it and try again.' using errcode = '40001';
    end if;
    update public.payroll_runs set pay_period_start = (p_payload ->> 'pay_period_start')::date, pay_period_end = (p_payload ->> 'pay_period_end')::date,
      payment_date = (p_payload ->> 'payment_date')::date, notes = nullif(p_payload ->> 'notes', ''), status = 'draft', reviewed_by = null, reviewed_at = null
     where corporation_id = p_corporation_id and id = v_id;
    delete from public.payroll_run_items where corporation_id = p_corporation_id and payroll_run_id = v_id;
  end if;
  for v_item in select e from pg_catalog.jsonb_array_elements(p_payload -> 'items') e loop
    v_n := v_n + 1;
    for v_key in select k from pg_catalog.jsonb_object_keys(v_item) k loop
      if not (v_key = any (v_item_allowed)) then raise exception 'Unknown field "%" on line %.', v_key, v_n using errcode = '22023'; end if;
    end loop;
    perform 1 from public.employees e where e.corporation_id = p_corporation_id and e.id = (v_item ->> 'employee_id')::uuid and e.status = 'active';
    if not found then raise exception 'Line %: choose an active employee.', v_n using errcode = '22023'; end if;
    insert into public.payroll_run_items (workspace_id, corporation_id, payroll_run_id, employee_id, gross_wages, federal_tax, provincial_tax, cpp, cpp2, ei,
      other_deductions, net_pay, employer_cpp, employer_ei, employer_benefits, notes)
    values (v_ws, p_corporation_id, v_id, (v_item ->> 'employee_id')::uuid, (v_item ->> 'gross_wages')::numeric, coalesce((v_item ->> 'federal_tax')::numeric, 0),
      coalesce((v_item ->> 'provincial_tax')::numeric, 0), coalesce((v_item ->> 'cpp')::numeric, 0), coalesce((v_item ->> 'cpp2')::numeric, 0),
      coalesce((v_item ->> 'ei')::numeric, 0), coalesce((v_item ->> 'other_deductions')::numeric, 0), (v_item ->> 'net_pay')::numeric,
      coalesce((v_item ->> 'employer_cpp')::numeric, 0), coalesce((v_item ->> 'employer_ei')::numeric, 0), coalesce((v_item ->> 'employer_benefits')::numeric, 0),
      nullif(v_item ->> 'notes', ''));
  end loop;
  return v_id;
exception when unique_violation then
  raise exception 'An employee appears twice in this run.' using errcode = '23505';
end $$;

create function workflow.delete_payroll_run_draft(p_actor_user_id uuid, p_corporation_id uuid, p_run_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_run public.payroll_runs;
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write');
  select * into v_run from public.payroll_runs r where r.corporation_id = p_corporation_id and r.id = p_run_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_run.status <> 'draft' then raise exception 'Only a draft payroll run can be deleted.' using errcode = '42501'; end if;
  delete from public.payroll_run_items where corporation_id = p_corporation_id and payroll_run_id = p_run_id;
  delete from public.payroll_runs where corporation_id = p_corporation_id and id = p_run_id;
end $$;

create function workflow.review_payroll_run(p_actor_user_id uuid, p_corporation_id uuid, p_run_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.review');
  update public.payroll_runs set status = 'reviewed', reviewed_by = p_actor_user_id, reviewed_at = pg_catalog.now()
   where corporation_id = p_corporation_id and id = p_run_id and status = 'draft';
  if not found then raise exception 'Only a draft payroll run can be marked reviewed.' using errcode = '22023'; end if;
end $$;

-- ── approve (R11a) ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- The control totals the entry must match, re-derived from the stored items (the only place amounts come from).
create function private.payroll_totals(p_corporation uuid, p_run uuid) returns table (
  gross numeric, employee_cra numeric, other_ded numeric, net numeric, er_cpp numeric, er_ei numeric, er_benefits numeric, bad_items integer)
language sql stable set search_path = '' as $$
  select coalesce(sum(i.gross_wages), 0), coalesce(sum(i.federal_tax + i.provincial_tax + i.cpp + i.cpp2 + i.ei), 0), coalesce(sum(i.other_deductions), 0),
         coalesce(sum(i.net_pay), 0), coalesce(sum(i.employer_cpp), 0), coalesce(sum(i.employer_ei), 0), coalesce(sum(i.employer_benefits), 0),
         (count(*) filter (where i.net_pay <> i.gross_wages - (i.federal_tax + i.provincial_tax + i.cpp + i.cpp2 + i.ei + i.other_deductions)))::integer
    from public.payroll_run_items i where i.corporation_id = p_corporation and i.payroll_run_id = p_run
$$;

create function ledger.verify_payroll_run(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  r public.payroll_runs; t record; v_loan_count integer; v_bank uuid; v_other integer;
  v_sal numeric; v_ecpp numeric; v_eei numeric; v_eben numeric; v_ded numeric; v_contrib numeric; v_acc numeric; v_netp numeric; v_dr_netp numeric; v_cash numeric; v_loans numeric;
begin
  select * into r from public.payroll_runs x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source payroll run not found in this corporation' using errcode = '22023'; end if;
  if p_event in ('reverse_approve', 'reverse_pay') then
    if p_kind <> 'reversal' then raise exception 'a reversal is a reversal' using errcode = '22023'; end if;
    return;
  end if;
  if p_kind <> 'standard' then raise exception 'a payroll entry is a standard entry' using errcode = '22023'; end if;
  select * into t from private.payroll_totals(p_corporation, p_source_id);
  if p_event = 'approve' then
    if p_entry_date is distinct from r.payment_date then raise exception 'the payroll entry is dated at the payment date' using errcode = '22023'; end if;
    if t.bad_items <> 0 then raise exception 'net pay must equal gross pay less the deductions on every line' using errcode = '22023'; end if;
    select coalesce(sum(x.debit) filter (where a.system_key = 'salaries'), 0), coalesce(sum(x.debit) filter (where a.system_key = 'employer_cpp'), 0),
           coalesce(sum(x.debit) filter (where a.system_key = 'employer_ei'), 0), coalesce(sum(x.debit) filter (where a.system_key = 'employer_benefits'), 0),
           coalesce(sum(x.credit) filter (where a.system_key = 'payroll_deductions'), 0), coalesce(sum(x.credit) filter (where a.system_key = 'employer_contrib_payable'), 0),
           coalesce(sum(x.credit) filter (where a.system_key = 'accrued_liabilities'), 0), coalesce(sum(x.credit) filter (where a.system_key = 'net_pay_payable'), 0),
           count(*) filter (where coalesce(a.system_key, '') not in ('salaries', 'employer_cpp', 'employer_ei', 'employer_benefits', 'payroll_deductions',
              'employer_contrib_payable', 'accrued_liabilities', 'net_pay_payable'))
      into v_sal, v_ecpp, v_eei, v_eben, v_ded, v_contrib, v_acc, v_netp, v_other
      from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
      join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
    if v_other <> 0 or v_sal <> t.gross or v_ecpp <> t.er_cpp or v_eei <> t.er_ei or v_eben <> t.er_benefits or v_ded <> t.employee_cra
       or v_contrib <> t.er_cpp + t.er_ei or v_acc <> t.other_ded + t.er_benefits or v_netp <> t.net then
      raise exception 'control total: the payroll entry does not match the run' using errcode = 'NL013';
    end if;
  elsif p_event = 'pay' then
    if p_entry_date is distinct from r.paid_on then raise exception 'the payment entry is dated at the date paid' using errcode = '22023'; end if;
    select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = r.paid_bank_account_id;
    select coalesce(sum(x.debit) filter (where a.system_key = 'net_pay_payable'), 0), coalesce(sum(x.credit) filter (where x.account_id = v_bank), 0),
           coalesce(sum(x.credit) filter (where a.system_key like 'shareholder\_loan:%'), 0),
           count(*) filter (where coalesce(a.system_key, '') <> 'net_pay_payable' and x.account_id is distinct from v_bank and coalesce(a.system_key, '') not like 'shareholder\_loan:%')
      into v_dr_netp, v_cash, v_loans, v_other
      from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
      join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
    if v_other <> 0 or v_dr_netp <> t.net or (r.settlement_method = 'bank_account' and (v_cash <> t.net or v_loans <> 0))
       or (r.settlement_method = 'shareholder_loan' and (v_loans <> t.net or v_cash <> 0)) then
      raise exception 'control total: the net pay settlement does not match the run' using errcode = 'NL013';
    end if;
  else
    raise exception 'unknown payroll event %', p_event using errcode = '22023';
  end if;
end $$;

create function ledger.verify_payroll_remittance(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare m public.payroll_remittances; v_bank uuid; v_ded numeric; v_er numeric; v_cash numeric; v_other integer;
begin
  select * into m from public.payroll_remittances x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source remittance not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'record' or p_kind <> 'standard' or p_entry_date is distinct from m.payment_date then
    raise exception 'the entry date must equal the remittance date' using errcode = '22023';
  end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = m.bank_account_id;
  select coalesce(sum(x.debit) filter (where a.system_key = 'payroll_deductions'), 0), coalesce(sum(x.debit) filter (where a.system_key = 'employer_contrib_payable'), 0),
         coalesce(sum(x.credit) filter (where x.account_id = v_bank), 0),
         count(*) filter (where coalesce(a.system_key, '') not in ('payroll_deductions', 'employer_contrib_payable') and x.account_id is distinct from v_bank)
    into v_ded, v_er, v_cash, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_other <> 0 or v_ded <> m.deductions_amount or v_er <> m.employer_amount or v_cash <> m.deductions_amount + m.employer_amount then
    raise exception 'control total: the remittance entry does not match' using errcode = 'NL013';
  end if;
end $$;

-- Dividends: ONLY the dividend, payable, bank and shareholder-loan accounts may appear (never an expense, never payroll).
create function ledger.verify_dividend(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare d public.dividend_distributions; v_decl numeric; v_pay_dr numeric; v_pay_cr numeric; v_cash numeric; v_loans numeric; v_bank uuid; v_other integer;
begin
  select * into d from public.dividend_distributions x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source dividend not found in this corporation' using errcode = '22023'; end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = d.settlement_bank_account_id;
  select coalesce(sum(x.debit) filter (where a.system_key = 'dividends_declared'), 0), coalesce(sum(x.debit) filter (where a.system_key = 'dividends_payable'), 0),
         coalesce(sum(x.credit) filter (where a.system_key = 'dividends_payable'), 0), coalesce(sum(x.credit) filter (where x.account_id = v_bank), 0),
         coalesce(sum(x.credit) filter (where a.system_key like 'shareholder\_loan:%'), 0),
         count(*) filter (where coalesce(a.system_key, '') not in ('dividends_declared', 'dividends_payable') and x.account_id is distinct from v_bank
                            and coalesce(a.system_key, '') not like 'shareholder\_loan:%')
    into v_decl, v_pay_dr, v_pay_cr, v_cash, v_loans, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if exists (select 1 from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid) join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id
              where a.account_type in ('expense', 'revenue')) then
    raise exception 'a dividend entry can never touch an expense or revenue account' using errcode = 'NL013';
  end if;
  if p_event in ('cancel_declare', 'cancel_settle') then
    if p_kind <> 'reversal' then raise exception 'a cancellation is a reversal' using errcode = '22023'; end if;
    return;
  end if;
  if p_kind <> 'standard' or v_other <> 0 then raise exception 'control total: the dividend entry has an unexpected line' using errcode = 'NL013'; end if;
  if p_event = 'declare' then
    if p_entry_date is distinct from d.declaration_date or v_decl <> d.gross_amount or v_pay_cr <> d.gross_amount or v_pay_dr <> 0 then
      raise exception 'control total: the declaration does not match the dividend' using errcode = 'NL013';
    end if;
  elsif p_event = 'settle' then
    if p_entry_date is distinct from d.payment_date or v_pay_dr <> d.gross_amount or v_decl <> 0
       or (d.settlement_method = 'bank_account' and (v_cash <> d.gross_amount or v_loans <> 0))
       or (d.settlement_method = 'shareholder_loan' and (v_loans <> d.gross_amount or v_cash <> 0)) then
      raise exception 'control total: the settlement does not match the dividend' using errcode = 'NL013';
    end if;
  else
    raise exception 'unknown dividend event %', p_event using errcode = '22023';
  end if;
end $$;

insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('payroll_run', 'Payroll run approval, net pay settlement and their reversals (R11a, R11b, R20)', 'ledger.verify_payroll_run(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard', 'reversal'], true),
  ('payroll_remittance', 'Payroll remittance to the CRA (R11c)', 'ledger.verify_payroll_remittance(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('dividend', 'Dividend declaration, settlement and cancellation (R12a-c)', 'ledger.verify_dividend(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard', 'reversal'], true);

create function workflow.approve_payroll_run(p_actor_user_id uuid, p_corporation_id uuid, p_run_id uuid, p_expected_row_version bigint, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; r public.payroll_runs; t record; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  select * into r from public.payroll_runs x where x.corporation_id = p_corporation_id and x.id = p_run_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if r.status in ('approved', 'paid') then return r.approve_entry_id; end if;
  if r.status not in ('draft', 'reviewed') then raise exception 'This payroll run cannot be approved.' using errcode = '22023'; end if;
  if p_expected_row_version is not null and p_expected_row_version <> r.row_version then
    raise exception 'This payroll run was changed by someone else. Reload it and try again.' using errcode = '40001';
  end if;
  select * into t from private.payroll_totals(p_corporation_id, p_run_id);
  if t.bad_items <> 0 then
    raise exception 'Net pay does not equal gross pay less the deductions on % line(s). A run that does not balance cannot be posted: correct the amounts.', t.bad_items using errcode = '22023';
  end if;
  if t.gross <= 0 then raise exception 'The run has no pay to post.' using errcode = '22023'; end if;
  v_entry := ledger.post_entry(p_corporation_id, r.payment_date, 'standard', 'payroll_run', p_run_id, 'approve',
    p_corporation_id::text || ':payroll_run:' || p_run_id::text || ':approve', p_lines, 'Payroll ' || r.pay_period_start || ' to ' || r.pay_period_end, 'R11a', 1);
  update public.payroll_runs set status = 'approved', approved_by = p_actor_user_id, approved_at = pg_catalog.now(), approve_entry_id = v_entry
   where corporation_id = p_corporation_id and id = p_run_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payroll_run.approved', 'payroll_run', p_run_id::text, null,
    pg_catalog.jsonb_build_object('gross', t.gross, 'net', t.net, 'entry_id', v_entry));
  return v_entry;
end $$;

-- ── pay the net (R11b) ───────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.pay_payroll_run(p_actor_user_id uuid, p_corporation_id uuid, p_run_id uuid, p_paid_on date, p_method text, p_bank_account_id uuid, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; r public.payroll_runs; v_entry uuid; i record; v_missing integer;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  select * into r from public.payroll_runs x where x.corporation_id = p_corporation_id and x.id = p_run_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if r.status = 'paid' then return r.pay_entry_id; end if;
  if r.status <> 'approved' then raise exception 'Only an approved payroll run can be marked paid.' using errcode = '22023'; end if;
  if p_paid_on is null or p_paid_on < r.payment_date then raise exception 'The date paid cannot be before the payment date.' using errcode = '22023'; end if;
  if p_method not in ('bank_account', 'shareholder_loan') then raise exception 'Choose how the net pay was settled.' using errcode = '22023'; end if;
  if p_method = 'bank_account' then
    perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = p_bank_account_id and b.status = 'active' and b.account_type not in ('credit_card', 'line_of_credit');
    if not found then raise exception 'Choose an active bank account.' using errcode = '22023'; end if;
    perform private.ensure_record_account(p_corporation_id, 'bank', p_bank_account_id);
  else
    select count(*) into v_missing from public.payroll_run_items it join public.employees e on e.corporation_id = it.corporation_id and e.id = it.employee_id
     where it.corporation_id = p_corporation_id and it.payroll_run_id = p_run_id and it.net_pay > 0 and e.shareholder_id is null;
    if v_missing > 0 then raise exception 'Net pay can be credited to a shareholder loan only when every employee on the run is a shareholder.' using errcode = '22023'; end if;
    for i in select distinct e.shareholder_id from public.payroll_run_items it join public.employees e on e.corporation_id = it.corporation_id and e.id = it.employee_id
              where it.corporation_id = p_corporation_id and it.payroll_run_id = p_run_id and it.net_pay > 0 loop
      perform private.ensure_record_account(p_corporation_id, 'shareholder', i.shareholder_id);
    end loop;
  end if;
  update public.payroll_runs set paid_on = p_paid_on, settlement_method = p_method, paid_bank_account_id = case when p_method = 'bank_account' then p_bank_account_id end
   where corporation_id = p_corporation_id and id = p_run_id;
  v_entry := ledger.post_entry(p_corporation_id, p_paid_on, 'standard', 'payroll_run', p_run_id, 'pay',
    p_corporation_id::text || ':payroll_run:' || p_run_id::text || ':pay', p_lines, 'Net pay ' || r.pay_period_start || ' to ' || r.pay_period_end, 'R11b', 1);
  update public.payroll_runs set status = 'paid', pay_entry_id = v_entry where corporation_id = p_corporation_id and id = p_run_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payroll_run.paid', 'payroll_run', p_run_id::text, null,
    pg_catalog.jsonb_build_object('method', p_method, 'entry_id', v_entry));
  return v_entry;
end $$;

create function workflow.reverse_payroll_run(p_actor_user_id uuid, p_corporation_id uuid, p_run_id uuid, p_reverse_date date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; r public.payroll_runs; v_pay_rev uuid; v_app_rev uuid; v_lp record;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  select * into r from public.payroll_runs x where x.corporation_id = p_corporation_id and x.id = p_run_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if r.status = 'reversed' then return; end if;
  if r.status not in ('approved', 'paid') then raise exception 'Only an approved or paid payroll run can be reversed.' using errcode = '22023'; end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'Give a reason of at least 5 characters.' using errcode = '22023'; end if;
  if p_reverse_date is null or p_reverse_date < coalesce(r.paid_on, r.payment_date) then raise exception 'The reversal date cannot be before the run was paid.' using errcode = '22023'; end if;
  if r.status = 'paid' then
    v_pay_rev := ledger.post_entry(p_corporation_id, p_reverse_date, 'reversal', 'payroll_run', p_run_id, 'reverse_pay',
      p_corporation_id::text || ':payroll_run:' || p_run_id::text || ':reverse_pay', ledger.reversal_lines(p_corporation_id, r.pay_entry_id), 'Reverse net pay', 'R20', 1, r.pay_entry_id);
  end if;
  v_app_rev := ledger.post_entry(p_corporation_id, p_reverse_date, 'reversal', 'payroll_run', p_run_id, 'reverse_approve',
    p_corporation_id::text || ':payroll_run:' || p_run_id::text || ':reverse_approve', ledger.reversal_lines(p_corporation_id, r.approve_entry_id), 'Reverse payroll', 'R20', 1, r.approve_entry_id);
  update public.payroll_runs set status = 'reversed', reversed_on = p_reverse_date, reverse_reason = btrim(p_reason),
      reverse_approve_entry_id = v_app_rev, reverse_pay_entry_id = v_pay_rev where corporation_id = p_corporation_id and id = p_run_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'payroll_run.reversed', 'payroll_run', p_run_id::text, null, pg_catalog.jsonb_build_object('reason', btrim(p_reason)));
end $$;

-- ── remittance (R11c) ────────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.record_payroll_remittance(p_actor_user_id uuid, p_corporation_id uuid, p_payload jsonb, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid; v_req uuid := (p_payload ->> 'client_request_id')::uuid; v_ded numeric := (p_payload ->> 'deductions_amount')::numeric;
  v_er numeric := (p_payload ->> 'employer_amount')::numeric; v_date date := (p_payload ->> 'payment_date')::date; v_bank uuid; v_entry uuid;
  v_bal_ded numeric; v_bal_er numeric;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'payroll.write') g;
  select x.id into v_id from public.payroll_remittances x where x.corporation_id = p_corporation_id and x.client_request_id = v_req;
  if found then return v_id; end if;
  if v_ded is null or v_er is null or v_ded < 0 or v_er < 0 or v_ded + v_er <= 0 or v_ded <> pg_catalog.round(v_ded, 2) or v_er <> pg_catalog.round(v_er, 2) then
    raise exception 'Enter the amounts remitted, to the cent.' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payroll_remit:' || p_corporation_id::text, 0));
  select coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'payroll_deductions'), 0), coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'employer_contrib_payable'), 0)
    into v_bal_ded, v_bal_er from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
   where l.corporation_id = p_corporation_id and a.system_key in ('payroll_deductions', 'employer_contrib_payable');
  if v_ded > v_bal_ded or v_er > v_bal_er then
    raise exception 'That is more than the payroll amounts currently owed (source deductions %, employer contributions %).', v_bal_ded, v_bal_er using errcode = '22023';
  end if;
  perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = (p_payload ->> 'bank_account_id')::uuid and b.status = 'active'
    and b.account_type not in ('credit_card', 'line_of_credit');
  if not found then raise exception 'Choose an active bank account.' using errcode = '22023'; end if;
  v_bank := private.ensure_record_account(p_corporation_id, 'bank', (p_payload ->> 'bank_account_id')::uuid);
  insert into public.payroll_remittances (workspace_id, corporation_id, window_start, window_end, payment_date, bank_account_id, deductions_amount, employer_amount, reference, client_request_id)
  values (v_ws, p_corporation_id, (p_payload ->> 'window_start')::date, (p_payload ->> 'window_end')::date, v_date, (p_payload ->> 'bank_account_id')::uuid, v_ded, v_er,
    nullif(p_payload ->> 'reference', ''), v_req) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, v_date, 'standard', 'payroll_remittance', v_id, 'record',
    p_corporation_id::text || ':payroll_remittance:' || v_id::text || ':record', p_lines, 'Payroll remittance to the CRA', 'R11c', 1);
  update public.payroll_remittances set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

-- ── dividends ────────────────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.declare_dividend(p_actor_user_id uuid, p_corporation_id uuid, p_payload jsonb, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_id uuid; v_key text; v_req uuid := nullif(p_payload ->> 'client_request_id', '')::uuid; v_entry uuid; v_sh uuid := (p_payload ->> 'shareholder_id')::uuid;
  v_allowed text[] := array['shareholder_id','declaration_date','payment_date','dividend_type','gross_amount','payment_reference','supporting_document_id','notes','client_request_id'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'dividend.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  select d.id into v_id from public.dividend_distributions d where d.corporation_id = p_corporation_id and d.client_request_id = v_req;
  if found then return v_id; end if;
  perform 1 from public.shareholders s where s.corporation_id = p_corporation_id and s.id = v_sh and s.status = 'active';
  if not found then raise exception 'Choose an active shareholder.' using errcode = '22023'; end if;
  insert into public.dividend_distributions (workspace_id, corporation_id, shareholder_id, declaration_date, payment_date, dividend_type, gross_amount, tax_year,
    payment_reference, supporting_document_id, notes, client_request_id)
  values (v_ws, p_corporation_id, v_sh, (p_payload ->> 'declaration_date')::date, (p_payload ->> 'payment_date')::date, p_payload ->> 'dividend_type',
    (p_payload ->> 'gross_amount')::numeric, extract(year from (p_payload ->> 'payment_date')::date)::integer, nullif(p_payload ->> 'payment_reference', ''),
    nullif(p_payload ->> 'supporting_document_id', '')::uuid, nullif(p_payload ->> 'notes', ''), v_req) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, (p_payload ->> 'declaration_date')::date, 'standard', 'dividend', v_id, 'declare',
    p_corporation_id::text || ':dividend:' || v_id::text || ':declare', p_lines, 'Dividend declared', 'R12a', 1);
  update public.dividend_distributions set declare_entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'dividend.declared', 'dividend', v_id::text, null,
    pg_catalog.jsonb_build_object('gross', (p_payload ->> 'gross_amount')::numeric, 'shareholder_id', v_sh));
  return v_id;
end $$;

create function workflow.settle_dividend(p_actor_user_id uuid, p_corporation_id uuid, p_dividend_id uuid, p_paid_on date, p_method text, p_bank_account_id uuid, p_reference text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; d public.dividend_distributions; v_entry uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'dividend.write') g;
  select * into d from public.dividend_distributions x where x.corporation_id = p_corporation_id and x.id = p_dividend_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if d.status = 'paid' then return d.settle_entry_id; end if;
  if d.status <> 'declared' then raise exception 'Only a declared dividend can be settled.' using errcode = '22023'; end if;
  if p_paid_on is null or p_paid_on < d.declaration_date then raise exception 'The payment date cannot be before the declaration date.' using errcode = '22023'; end if;
  if p_method not in ('bank_account', 'shareholder_loan') then raise exception 'Choose bank payment or a credit to the shareholder loan.' using errcode = '22023'; end if;
  if p_method = 'bank_account' then
    perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = p_bank_account_id and b.status = 'active' and b.account_type not in ('credit_card', 'line_of_credit');
    if not found then raise exception 'Choose an active bank account.' using errcode = '22023'; end if;
    perform private.ensure_record_account(p_corporation_id, 'bank', p_bank_account_id);
  else
    perform private.ensure_record_account(p_corporation_id, 'shareholder', d.shareholder_id);
  end if;
  update public.dividend_distributions set payment_date = p_paid_on, tax_year = extract(year from p_paid_on)::integer, settlement_method = p_method,
      settlement_bank_account_id = case when p_method = 'bank_account' then p_bank_account_id end, payment_reference = coalesce(nullif(p_reference, ''), payment_reference)
   where corporation_id = p_corporation_id and id = p_dividend_id;
  v_entry := ledger.post_entry(p_corporation_id, p_paid_on, 'standard', 'dividend', p_dividend_id, 'settle',
    p_corporation_id::text || ':dividend:' || p_dividend_id::text || ':settle', p_lines,
    case p_method when 'bank_account' then 'Dividend paid' else 'Dividend credited to the shareholder loan' end, case p_method when 'bank_account' then 'R12b' else 'R12c' end, 1);
  update public.dividend_distributions set status = 'paid', settle_entry_id = v_entry where corporation_id = p_corporation_id and id = p_dividend_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'dividend.settled', 'dividend', p_dividend_id::text, null,
    pg_catalog.jsonb_build_object('method', p_method, 'entry_id', v_entry));
  return v_entry;
end $$;

create function workflow.cancel_dividend(p_actor_user_id uuid, p_corporation_id uuid, p_dividend_id uuid, p_date date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; d public.dividend_distributions; v_a uuid; v_b uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'dividend.write') g;
  select * into d from public.dividend_distributions x where x.corporation_id = p_corporation_id and x.id = p_dividend_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if d.status = 'cancelled' then return; end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then raise exception 'Give a reason of at least 5 characters.' using errcode = '22023'; end if;
  if p_date is null or p_date < coalesce(d.payment_date, d.declaration_date) and d.status = 'paid' or p_date < d.declaration_date then
    raise exception 'The cancellation date cannot be before the dividend.' using errcode = '22023';
  end if;
  if d.status = 'paid' then
    v_b := ledger.post_entry(p_corporation_id, p_date, 'reversal', 'dividend', p_dividend_id, 'cancel_settle',
      p_corporation_id::text || ':dividend:' || p_dividend_id::text || ':cancel_settle', ledger.reversal_lines(p_corporation_id, d.settle_entry_id), 'Cancel dividend payment', 'R20', 1, d.settle_entry_id);
  end if;
  v_a := ledger.post_entry(p_corporation_id, p_date, 'reversal', 'dividend', p_dividend_id, 'cancel_declare',
    p_corporation_id::text || ':dividend:' || p_dividend_id::text || ':cancel_declare', ledger.reversal_lines(p_corporation_id, d.declare_entry_id), 'Cancel dividend declaration', 'R20', 1, d.declare_entry_id);
  update public.dividend_distributions set status = 'cancelled', cancel_reason = btrim(p_reason), cancelled_on = p_date, cancel_declare_entry_id = v_a, cancel_settle_entry_id = v_b
   where corporation_id = p_corporation_id and id = p_dividend_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'dividend.cancelled', 'dividend', p_dividend_id::text, null, pg_catalog.jsonb_build_object('reason', btrim(p_reason)));
end $$;

-- T5 preparation status, notes, the resolution document and the payment reference: record-keeping that never touches the ledger.
create function workflow.update_dividend_records(p_actor_user_id uuid, p_corporation_id uuid, p_dividend_id uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text; v_allowed text[] := array['t5_status', 'supporting_document_id', 'notes', 'payment_reference']; d public.dividend_distributions;
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'dividend.write');
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  select * into d from public.dividend_distributions x where x.corporation_id = p_corporation_id and x.id = p_dividend_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if d.status = 'cancelled' then raise exception 'A cancelled dividend cannot change.' using errcode = '42501'; end if;
  update public.dividend_distributions set
    t5_status = case when p_payload ? 't5_status' then p_payload ->> 't5_status' else t5_status end,
    supporting_document_id = case when p_payload ? 'supporting_document_id' then nullif(p_payload ->> 'supporting_document_id', '')::uuid else supporting_document_id end,
    notes = case when p_payload ? 'notes' then nullif(p_payload ->> 'notes', '') else notes end,
    payment_reference = case when p_payload ? 'payment_reference' then nullif(p_payload ->> 'payment_reference', '') else payment_reference end
   where corporation_id = p_corporation_id and id = p_dividend_id;
end $$;

-- ── facts for the advisories and the year-end checklist ────────────────────────────────────────────────────────────────────
create function workflow.advisory_facts(p_actor_user_id uuid, p_corporation_id uuid, p_asof date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_clients integer; v_total_invoices integer; v_employees integer; v_loans jsonb;
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'corporation.read');
  select count(distinct i.client_id), count(*) into v_clients, v_total_invoices from public.invoices i
   where i.corporation_id = p_corporation_id and i.status <> 'draft' and i.status <> 'void' and i.issue_date > (p_asof - interval '12 months')::date and i.issue_date <= p_asof;
  select count(*) into v_employees from public.employees e where e.corporation_id = p_corporation_id and e.status = 'active' and e.shareholder_id is null
     and (e.end_date is null or e.end_date >= p_asof);
  return pg_catalog.jsonb_build_object('clients_invoiced_12m', v_clients, 'invoices_12m', v_total_invoices, 'non_shareholder_employees', v_employees, 'asof', p_asof);
end $$;

grant execute on function workflow.save_employee(uuid, uuid, uuid, jsonb), workflow.save_payroll_profile(uuid, uuid, uuid, jsonb),
  workflow.review_employee_ei(uuid, uuid, uuid, text, text), workflow.save_payroll_run(uuid, uuid, uuid, jsonb),
  workflow.delete_payroll_run_draft(uuid, uuid, uuid), workflow.review_payroll_run(uuid, uuid, uuid),
  workflow.approve_payroll_run(uuid, uuid, uuid, bigint, jsonb), workflow.pay_payroll_run(uuid, uuid, uuid, date, text, uuid, jsonb),
  workflow.reverse_payroll_run(uuid, uuid, uuid, date, text), workflow.record_payroll_remittance(uuid, uuid, jsonb, jsonb),
  workflow.declare_dividend(uuid, uuid, jsonb, jsonb), workflow.settle_dividend(uuid, uuid, uuid, date, text, uuid, text, jsonb),
  workflow.cancel_dividend(uuid, uuid, uuid, date, text), workflow.update_dividend_records(uuid, uuid, uuid, jsonb),
  workflow.advisory_facts(uuid, uuid, date) to service_role;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and (
      (n.nspname = 'workflow' and p.proname in ('save_employee', 'save_payroll_profile', 'review_employee_ei', 'save_payroll_run', 'delete_payroll_run_draft',
         'review_payroll_run', 'approve_payroll_run', 'pay_payroll_run', 'reverse_payroll_run', 'record_payroll_remittance', 'declare_dividend',
         'settle_dividend', 'cancel_dividend', 'update_dividend_records', 'advisory_facts'))
      or (n.nspname = 'private' and p.proname in ('payroll_totals'))
      or (n.nspname = 'ledger' and p.proname in ('verify_payroll_run', 'verify_payroll_remittance', 'verify_dividend')))
  loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;
set role nl_workflow;
grant execute on function private.payroll_totals(uuid, uuid) to postgres;
reset role;
revoke create on schema private, public, workflow, ledger from nl_workflow;
