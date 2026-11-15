-- Phase 4 / 2: reference data and GIFI mapping.
-- EVERYTHING here is `model_extracted`: it was read from the official canada.ca pages through a summarising fetch tool on
-- 2026-11-14 (DECISIONS D-90), NOT from the RC4088 PDF and not by a person. Rows carry their URL; nothing is marked `verified`.
-- Screens that use a rate say it is an estimate. GIFI codes that could not be confirmed are left unmapped.

grant create on schema ledger, public to nl_workflow;

insert into ref.gst_hst_rates (jurisdiction, tax_name, rate, effective_from, effective_to, source_url, verification_status, notes)
select j, t, r, f, e,
  'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate/calculator.html',
  'model_extracted', n
from (values
  ('AB','GST',5,date '2024-01-01',null::date,'Page dated 2025-04-01: no change since 2024-01-01 appears. Earlier dates are not seeded.'),
  ('BC','GST',5,date '2024-01-01',null,'GST only; BC PST is not tracked by NorthLedger'),
  ('MB','GST',5,date '2024-01-01',null,'GST only; MB RST is not tracked'),
  ('NB','HST',15,date '2024-01-01',null,null),
  ('NL','HST',15,date '2024-01-01',null,null),
  ('NT','GST',5,date '2024-01-01',null,null),
  ('NS','HST',15,date '2016-10-01',date '2025-03-31','Page: 15% from 2016-10-01 to 2025-03-31'),
  ('NS','HST',14,date '2025-04-01',null,'Page: HST decreased to 14% on 2025-04-01'),
  ('NU','GST',5,date '2024-01-01',null,null),
  ('ON','HST',13,date '2024-01-01',null,null),
  ('PE','HST',15,date '2024-01-01',null,null),
  ('QC','GST',5,date '2024-01-01',null,'GST only; QST is not tracked'),
  ('SK','GST',5,date '2024-01-01',null,'GST only; SK PST is not tracked'),
  ('YT','GST',5,date '2024-01-01',null,null)
) as v (j, t, r, f, e, n);

insert into ref.expense_tax_rules (rule_type, value, effective_from, source_url, verification_status, notes) values
  ('meals_itc_percent', 50, date '2024-01-01',
   'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/calculate-prepare-report/input-tax-credit/calculate-methods.html',
   'model_extracted', 'CRA page (2025-06-16): 50% of the GST/HST paid on food, beverages and entertainment; special rules exist (Method 2, charities). Estimate only.'),
  ('meals_deduction_percent', 50, date '2024-01-01',
   'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4012/t2-corporation-income-tax-guide-chapter-3-page-3-t2-return.html',
   'model_extracted', 'Income-tax limit, a reporting label only: the ledger books the full cost. Exceptions exist (office parties, billed meals). Estimate only.');

insert into ref.vehicle_rate_rules (region, first_km_limit, rate_first, rate_after, effective_from, effective_to, source_url, verification_status, notes)
select r, 5000, f, a, d1, d2,
  'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/benefits-allowances/automobile/automobile-motor-vehicle-allowances.html',
  'model_extracted', 'Prescribed per-kilometre rates for a reasonable allowance (s.7306). Dollars per km.'
from (values
  ('provinces', 0.70, 0.64, date '2024-01-01', date '2024-12-31'),
  ('provinces', 0.72, 0.66, date '2025-01-01', date '2025-12-31'),
  ('provinces', 0.73, 0.67, date '2026-01-01', null::date),
  ('territories', 0.74, 0.68, date '2024-01-01', date '2024-12-31'),
  ('territories', 0.76, 0.70, date '2025-01-01', date '2025-12-31'),
  ('territories', 0.77, 0.71, date '2026-01-01', null)
) as v (r, f, a, d1, d2);

create table ref.gifi_codes (
  code                text primary key check (code ~ '^[0-9]{4}$'),
  description         text not null,
  source_url          text not null,
  revision            text not null,
  verification_status text not null check (verification_status in ('verified', 'model_extracted', 'unverified'))
);
alter table ref.gifi_codes enable row level security;
alter table ref.gifi_codes force row level security;
grant select on ref.gifi_codes to authenticated, nl_workflow;
create policy gifi_codes_read on ref.gifi_codes for select to authenticated, nl_workflow using (true);
insert into ref.table_classes (table_name, class) values ('ref.gifi_codes', 'global_reference');
insert into ref.gifi_codes (code, description, source_url, revision, verification_status)
select c, d, 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4088/general-index-financial-information-gifi.html',
  'RC4088(E) Rev. 23 (HTML page, not the PDF)', 'model_extracted'
from (values
  ('1000','Cash and deposits'),('1060','Accounts receivable'),('1066','Taxes receivable'),('1300','Due from shareholder(s)/director(s)'),
  ('2620','Amounts payable and accrued liabilities'),('2680','Taxes payable'),('2780','Due to shareholder(s)/director(s)'),
  ('3500','Common shares'),('3600','Retained earnings/deficit'),('3700','Dividends declared'),
  ('8000','Trade sales of goods and services'),('8230','Other revenue'),('8231','Foreign exchange gains/losses'),
  ('8523','Meals and entertainment'),('8521','Advertising'),('8690','Insurance'),('8710','Interest and bank charges'),
  ('8760','Business taxes, licences, and memberships'),('8810','Office expenses'),('8860','Professional fees'),
  ('8871','Management and administration fees'),('8910','Rental'),('8960','Repairs and maintenance'),
  ('9060','Salaries and wages'),('9200','Travel expenses'),('9220','Utilities'),('9224','Fuel costs'),
  ('9225','Telephone and telecommunications'),('9281','Vehicle expenses')
) as v (c, d);

-- Map accounts. A code is applied only when it is in ref.gifi_codes. Not mapped: capital asset classes, bad debts, amortization,
-- loans from shareholders (no printed CRA description), payroll and tax accounts: left for the accountant.
create function ledger.apply_gifi_defaults(p_corporation uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update ledger.accounts a set gifi_code = m.code
  from (values ('ar','1060'),('itc_receivable','1066'),('ap','2620'),('gst_collected','2680'),('gst_net_payable','2680'),
    ('share_capital','3500'),('retained_earnings','3600'),('dividends_declared','3700'),('revenue_services','8000'),
    ('other_income','8230'),('fx_gain','8231'),('fx_loss','8231'),('salaries','9060')) m (key, code)
  where a.corporation_id = p_corporation and a.system_key = m.key and a.gifi_code is null;
  update ledger.accounts a set gifi_code = m.gifi
  from (values ('6200','8910'),('6300','8860'),('6310','8860'),('6320','8860'),('6330','8760'),('6340','8690'),
    ('6220','8810'),('6230','9220'),('6240','9225'),('6250','9225'),('6260','8960'),('6600','9224'),('6610','9281'),
    ('6620','9281'),('6630','9281'),('6640','9281'),('6650','9281'),('6720','9200'),('6730','9200'),('6740','9200'),
    ('6750','9200'),('6760','9200'),('6800','8523'),('6810','8523'),('6820','8523'),('6830','8523'),
    ('6500','8521'),('6510','8521'),('6520','8521'),('6870','8710'),('6871','8710'),('6872','8871')) m (code, gifi)
  where a.corporation_id = p_corporation and a.code = m.code and not a.is_system and a.gifi_code is null;
end $$;

-- the provisioning trigger now also applies the defaults (it runs after the chart and the categories exist)
set role nl_workflow;
create or replace function ledger.provision_categories_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform ledger.seed_default_categories(new.id, new.workspace_id);
  perform ledger.apply_gifi_defaults(new.id);
  return null;
end $$;
reset role;
do $$
declare c record;
begin
  for c in select id from public.corporations loop perform ledger.apply_gifi_defaults(c.id); end loop;
end $$;
alter function ledger.apply_gifi_defaults(uuid) owner to nl_workflow;
revoke create on schema ledger, public from nl_workflow;
