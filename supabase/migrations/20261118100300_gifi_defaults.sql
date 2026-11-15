-- GIFI codes: verification and default mapping of system and default-category accounts.
-- VERIFIED on 2026-11-15 against the official PDF "RC4088(E) Rev.23" (https://www.canada.ca/content/dam/cra-arc/formspubs/pub/rc4088/rc4088-23e.pdf,
-- created 2023-08-10): each of the 29 seeded codes was found in the PDF with the same description. The CHOICE of code for an account is a
-- suggestion to confirm with an accountant (OQ-29); accounts whose fit is ambiguous are left unmapped and can be typed in the setup screen.
update ref.gifi_codes set verification_status = 'verified',
  source_url = 'https://www.canada.ca/content/dam/cra-arc/formspubs/pub/rc4088/rc4088-23e.pdf', revision = 'RC4088(E) Rev.23 (PDF), checked 2026-11-15';

create table ref.gifi_account_defaults (
  match_kind  text not null check (match_kind in ('system_key', 'account_name')),
  match_value text not null,
  gifi_code   text not null references ref.gifi_codes (code),
  primary key (match_kind, match_value)
);
alter table ref.gifi_account_defaults enable row level security;
alter table ref.gifi_account_defaults force row level security;
grant select on ref.gifi_account_defaults to authenticated, nl_workflow;
create policy gifi_account_defaults_read on ref.gifi_account_defaults for select to authenticated, nl_workflow using (true);
insert into ref.table_classes (table_name, class) values ('ref.gifi_account_defaults', 'global_reference');
insert into ref.gifi_account_defaults (match_kind, match_value, gifi_code) values
  ('system_key', 'ar', '1060'), ('system_key', 'itc_receivable', '1066'), ('system_key', 'ap', '2620'), ('system_key', 'accrued_liabilities', '2620'),
  ('system_key', 'gst_collected', '2680'), ('system_key', 'gst_net_payable', '2680'), ('system_key', 'retained_earnings', '3600'),
  ('system_key', 'dividends_declared', '3700'), ('system_key', 'revenue_services', '8000'), ('system_key', 'other_income', '8230'),
  ('system_key', 'fx_gain', '8231'), ('system_key', 'fx_loss', '8231'), ('system_key', 'salaries', '9060'), ('system_key', 'vehicle_allowance', '9281'),
  ('account_name', 'Office rent', '8910'), ('account_name', 'Office supplies', '8810'), ('account_name', 'Utilities', '9220'),
  ('account_name', 'Telephone', '9225'), ('account_name', 'Repairs and maintenance', '8960'), ('account_name', 'Accounting and bookkeeping', '8860'),
  ('account_name', 'Legal', '8860'), ('account_name', 'Memberships and licences', '8760'), ('account_name', 'Insurance', '8690'),
  ('account_name', 'Advertising and digital marketing', '8521'), ('account_name', 'Fuel', '9224'), ('account_name', 'Vehicle insurance', '9281'),
  ('account_name', 'Vehicle maintenance and repairs', '9281'), ('account_name', 'Flights', '9200'), ('account_name', 'Accommodation', '9200'),
  ('account_name', 'Ground transportation', '9200'), ('account_name', 'Business meals', '8523'), ('account_name', 'Client meetings', '8523'),
  ('account_name', 'Entertainment', '8523'), ('account_name', 'Business events', '8523'), ('account_name', 'Bank charges', '8710');

-- a new account without a code gets the default (never overrides a code that was given)
create function ledger.apply_gifi_default() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.gifi_code is null then
    select d.gifi_code into new.gifi_code from ref.gifi_account_defaults d
     where (d.match_kind = 'system_key' and d.match_value = new.system_key) or (d.match_kind = 'account_name' and new.system_key is null and d.match_value = new.name)
     order by d.match_kind limit 1;
  end if;
  return new;
end $$;
create trigger accounts_gifi_default before insert on ledger.accounts for each row execute function ledger.apply_gifi_default();

grant create on schema ledger to nl_workflow;
alter function ledger.apply_gifi_default() owner to nl_workflow;
revoke create on schema ledger from nl_workflow;
