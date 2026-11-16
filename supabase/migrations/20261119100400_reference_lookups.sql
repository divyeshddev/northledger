-- Phase 5 / 5: read-only public views over the new reference tables (the ref schema is not exposed to the Data API).
create view public.gst_hst_rule_lookup with (security_invoker = true) as
  select id, rule_type, value::text as value, effective_from, effective_to, source_url, verified_at, verification_status, notes from ref.gst_hst_rules;
create view public.quick_method_column_lookup with (security_invoker = true) as
  select id, jurisdiction, rate_column, effective_from, effective_to, source_url, verified_at, verification_status, notes from ref.quick_method_columns;
create view public.quick_method_rate_lookup with (security_invoker = true) as
  select id, supply_group, rate_column, applicable_rate::text as applicable_rate, remittance_percent::text as remittance_percent,
         effective_from, effective_to, source_url, verified_at, verification_status, notes from ref.quick_method_rates;
create view public.remittance_due_rule_lookup with (security_invoker = true) as
  select id, remitter_type, window_kind, from_day, to_day, month_offset, due_day, effective_from, effective_to, source_url, verified_at, verification_status, notes
    from ref.remittance_due_rules;
create view public.payroll_reference_lookup with (security_invoker = true) as
  select id, tax_year, kind, value::text as value, source_url, verified_at, verification_status, notes from ref.payroll_reference_values;
grant select on public.gst_hst_rule_lookup, public.quick_method_column_lookup, public.quick_method_rate_lookup,
  public.remittance_due_rule_lookup, public.payroll_reference_lookup to authenticated;
