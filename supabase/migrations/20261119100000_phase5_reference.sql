-- Phase 5 / 1: versioned reference data for GST/HST rules, Quick Method rates, payroll remittance due dates and payroll
-- reference values. Every row has a source and a verification status. NOTHING here is `verified` by a human: the figures were
-- read from canada.ca through a fetch helper on 2026-11-15 (model_extracted). They drive estimates only, always labelled.
-- Design: CALCULATION-BOUNDARIES.md §1, §2; DECISIONS D-104 onward.

create table ref.gst_hst_rules (
  id                  uuid primary key default gen_random_uuid(),
  rule_type           text not null check (rule_type in ('small_supplier_threshold', 'quick_method_credit_percent',
                        'quick_method_credit_cap', 'quick_method_eligibility_limit')),
  value               numeric(19,4) not null check (value >= 0),
  effective_from      date not null,
  effective_to        date,
  source_url          text not null,
  verified_at         date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes               text,
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (rule_type with =, daterange(effective_from, effective_to, '[]') with &&)
);

-- Quick Method (RC4058 Rev. 25). The rate depends on the column of the PROVINCE OF THE SUPPLIER'S PERMANENT ESTABLISHMENT
-- (1 = GST 5%, 2 = HST 13%, 3 = HST 14%, 4 = HST 15%) and on the tax rate that applies to the supply. Services group only.
create table ref.quick_method_columns (
  id             uuid primary key default gen_random_uuid(),
  jurisdiction   text not null check (jurisdiction in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  rate_column    smallint not null check (rate_column between 1 and 4),
  effective_from date not null,
  effective_to   date,
  source_url     text not null,
  verified_at    date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes          text,
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (jurisdiction with =, daterange(effective_from, effective_to, '[]') with &&)
);
create table ref.quick_method_rates (
  id                 uuid primary key default gen_random_uuid(),
  supply_group       text not null check (supply_group in ('services')),
  rate_column        smallint not null check (rate_column between 1 and 4),
  applicable_rate    numeric(7,4) not null check (applicable_rate in (5, 13, 14, 15)),
  remittance_percent numeric(7,4) not null check (remittance_percent >= 0 and remittance_percent <= 100),
  effective_from     date not null,
  effective_to       date,
  source_url         text not null,
  verified_at        date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes              text,
  check (effective_to is null or effective_to >= effective_from),
  exclude using gist (supply_group with =, rate_column with =, applicable_rate with =,
                      daterange(effective_from, effective_to, '[]') with &&)
);

-- Payroll remittance due dates by remitter type (T4001). A row says: a payment dated on day [from_day, to_day] of a window falls due
-- on due_day of the month `month_offset` months after the window's month (window = month, quarter or half month).
create table ref.remittance_due_rules (
  id             uuid primary key default gen_random_uuid(),
  remitter_type  text not null check (remitter_type in ('regular', 'quarterly', 'accelerated_1', 'accelerated_2')),
  window_kind    text not null check (window_kind in ('month', 'quarter', 'half_month')),
  from_day       smallint not null check (from_day between 1 and 31),
  to_day         smallint not null check (to_day between 1 and 31),
  month_offset   smallint not null check (month_offset between 0 and 2),
  due_day        smallint not null check (due_day between 1 and 31),
  effective_from date not null,
  effective_to   date,
  source_url     text not null,
  verified_at    date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes          text,
  check (effective_to is null or effective_to >= effective_from)
);

-- Reference figures shown beside payroll entry and used only for sanity WARNINGS (never to compute a deduction).
create table ref.payroll_reference_values (
  id             uuid primary key default gen_random_uuid(),
  tax_year       integer not null check (tax_year between 2000 and 2100),
  kind           text not null check (kind in ('cpp_ympe', 'cpp_basic_exemption', 'cpp_employee_rate_percent', 'cpp_max_employee',
                   'ei_max_insurable', 'ei_employee_rate_percent', 'ei_employer_multiple')),
  value          numeric(19,4) not null,
  source_url     text not null,
  verified_at    date,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified')),
  notes          text,
  unique (tax_year, kind)
);

do $$
declare t text;
begin
  for t in select unnest(array['gst_hst_rules', 'quick_method_columns', 'quick_method_rates', 'remittance_due_rules', 'payroll_reference_values'])
  loop
    execute format('alter table ref.%I enable row level security', t);
    execute format('alter table ref.%I force row level security', t);
    execute format('grant select on ref.%I to authenticated, nl_workflow', t);
    execute format('create policy %1$s_read on ref.%1$I for select to authenticated, nl_workflow using (true)', t);
    execute format('insert into ref.table_classes (table_name, class) values (%L, %L)', 'ref.' || t, 'global_reference');
  end loop;
end $$;

-- ── seed data (model_extracted; read 2026-11-15) ────────────────────────────────────────────────────────────────────────
insert into ref.gst_hst_rules (rule_type, value, effective_from, source_url, verified_at, verification_status, notes) values
  ('small_supplier_threshold', 30000, date '2000-01-01',
   'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4022/general-information-gst-hst-registrants.html',
   null, 'model_extracted', 'Advisory only: $30,000 over a single calendar quarter or the last four consecutive calendar quarters. Not a registration determination.'),
  ('quick_method_credit_percent', 1, date '2000-01-01',
   'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html',
   null, 'model_extracted', '1% credit on the first $30,000 of tax-included revenue from eligible supplies in each fiscal year; no carry-forward.'),
  ('quick_method_credit_cap', 30000, date '2000-01-01',
   'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html',
   null, 'model_extracted', 'First $30,000 of tax-included eligible revenue per fiscal year.'),
  ('quick_method_eligibility_limit', 400000, date '2000-01-01',
   'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html',
   null, 'model_extracted', 'Worldwide taxable supplies (tax included, zero-rated included) of $400,000 or less in either of two four-quarter periods. Associates are included by CRA; NorthLedger does not see them.');

insert into ref.quick_method_columns (jurisdiction, rate_column, effective_from, effective_to, source_url, verification_status, notes)
select j, 1, date '2008-01-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html',
       'model_extracted', 'GST 5% column'
from unnest(array['AB','MB','SK','NT','NU','YT']) j;
insert into ref.quick_method_columns (jurisdiction, rate_column, effective_from, effective_to, source_url, verification_status, notes) values
  ('BC', 1, date '2008-01-01', date '2010-06-30', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', 'The page lists no column for 2010-07-01 to 2013-03-31 (HST period).'),
  ('BC', 1, date '2013-04-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', null),
  ('ON', 2, date '2010-07-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', 'HST 13% column'),
  ('NS', 4, date '2010-07-01', date '2025-03-31', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', 'HST 15% column'),
  ('NS', 3, date '2025-04-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', 'HST 14% column'),
  ('NB', 4, date '2016-07-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', null),
  ('NL', 4, date '2016-07-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', null),
  ('PE', 4, date '2016-10-01', null, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted', null);

-- services group, percentages as printed on the page: rows are the applicable rate, columns are the supplier's column
insert into ref.quick_method_rates (supply_group, rate_column, applicable_rate, remittance_percent, effective_from, source_url, verification_status, notes)
select 'services', v.col, v.rate, v.pct, date '2010-07-01',
       'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4058/quick-method-accounting-gst-hst.html', 'model_extracted',
       'RC4058(E) Rev. 25, services group (businesses that do not qualify for the goods-for-resale group). Read 2026-11-15 through a fetch helper.'
from (values
  (1,  5, 3.6), (2,  5, 1.8), (3,  5, 1.6), (4,  5, 1.4),
  (1, 13, 10.5), (2, 13, 8.8), (3, 13, 8.6), (4, 13, 8.4),
  (1, 14, 11.3), (2, 14, 9.6), (3, 14, 9.4), (4, 14, 9.2),
  (1, 15, 12.0), (2, 15, 10.4), (3, 15, 10.2), (4, 15, 10.0)
) as v (col, rate, pct);

-- T4001 remitter types. accelerated_2 has no rows: its due dates depend on the date of the pay and are NOT calculated.
insert into ref.remittance_due_rules (remitter_type, window_kind, from_day, to_day, month_offset, due_day, effective_from, source_url, verification_status, notes) values
  ('regular', 'month', 1, 31, 1, 15, date '2000-01-01', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4001/employers-guide-payroll-deductions-remittances.html', 'model_extracted', 'Due the 15th of the month after the month the pay was made. Weekends and holidays are not applied.'),
  ('quarterly', 'quarter', 1, 31, 1, 15, date '2000-01-01', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4001/employers-guide-payroll-deductions-remittances.html', 'unverified', 'Due the 15th of the month after the calendar quarter. Eligibility conditions for quarterly remitting are UNVERIFIED.'),
  ('accelerated_1', 'half_month', 1, 15, 0, 25, date '2000-01-01', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4001/employers-guide-payroll-deductions-remittances.html', 'model_extracted', 'Pay made on the 1st to 15th: due the 25th of the same month.'),
  ('accelerated_1', 'half_month', 16, 31, 1, 10, date '2000-01-01', 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4001/employers-guide-payroll-deductions-remittances.html', 'model_extracted', 'Pay made on the 16th to month end: due the 10th of the next month.');

-- 2026 CPP / EI reference figures (CRA-REFERENCES: model-extracted; the 2027 CPP row looked inconsistent and is NOT seeded).
insert into ref.payroll_reference_values (tax_year, kind, value, source_url, verification_status, notes) values
  (2026, 'cpp_ympe', 74600, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html', 'model_extracted', 'Year maximum pensionable earnings'),
  (2026, 'cpp_basic_exemption', 3500, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html', 'model_extracted', null),
  (2026, 'cpp_employee_rate_percent', 5.95, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html', 'model_extracted', null),
  (2026, 'cpp_max_employee', 4230.45, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/canada-pension-plan-cpp/cpp-contribution-rates-maximums-exemptions.html', 'model_extracted', 'Base CPP only. CPP2 figures are UNVERIFIED and not seeded.'),
  (2026, 'ei_max_insurable', 68900, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/employment-insurance-ei/ei-premium-rates-maximums.html', 'model_extracted', 'Outside Quebec'),
  (2026, 'ei_employee_rate_percent', 1.63, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/employment-insurance-ei/ei-premium-rates-maximums.html', 'model_extracted', 'Outside Quebec'),
  (2026, 'ei_employer_multiple', 1.4, 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/payroll-deductions-contributions/employment-insurance-ei/ei-premium-rates-maximums.html', 'model_extracted', 'Employer premium = 1.4 x the employee premium');
