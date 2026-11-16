-- Phase 5 / 6: feature flags for calculations that stay recordkeeping-only until a CPA has signed them (CALCULATION-BOUNDARIES §6,
-- D-115, owner decision 2026-11-15). Global reference data, changed by a migration only (after the checklist row is signed).
create table ref.feature_flags (
  key              text primary key check (key ~ '^[a-z_]{1,60}$'),
  enabled          boolean not null default false,
  description      text not null,
  cpa_validated_on date,
  check (not enabled or cpa_validated_on is not null)   -- a calculation cannot be switched on without a recorded validation date
);
alter table ref.feature_flags enable row level security;
alter table ref.feature_flags force row level security;
grant select on ref.feature_flags to authenticated, nl_workflow;
create policy feature_flags_read on ref.feature_flags for select to authenticated, nl_workflow using (true);
insert into ref.table_classes (table_name, class) values ('ref.feature_flags', 'global_reference');
insert into ref.feature_flags (key, enabled, description) values
  ('quick_method_estimate', false, 'Show the Quick Method remittance estimate (and use it as a suggestion). Off: the worksheet shows collected tax, revenue and the remittance the person enters from their return, nothing calculated.');
create view public.feature_flag_lookup with (security_invoker = true) as
  select key, enabled, description, cpa_validated_on from ref.feature_flags;
grant select on public.feature_flag_lookup to authenticated;
