import type { DecimalColumns } from './rows';

/**
 * Column lists and decimal maps for the Phase 3 resources. One place, so every route returns the same shape.
 *
 * Decimal columns are selected as `col::text`: PostgREST would otherwise send a JSON number and the client would parse it into
 * a double, silently losing digits on a large amount. As text they arrive exactly as stored (CLAUDE.md §7).
 */
export const CLIENT_COLUMNS =
  'id, name, company_name, email, phone, website, billing_address_line1, billing_address_line2, billing_city, billing_region, billing_postal_code, billing_country, tax_identifier, payment_terms_days, currency, province_for_tax, is_non_resident, notes, status, created_at, updated_at';
export const CONTACT_COLUMNS =
  'id, client_id, name, email, phone, position, is_primary, created_at';
export const SUPPLIER_COLUMNS =
  'id, name, email, phone, website, tax_number, notes, status, created_at, updated_at';
export const CONTRACT_COLUMNS =
  'id, client_id, contract_number, title, description, contract_type, billing_model, hourly_rate::text, daily_rate::text, fixed_amount::text, monthly_retainer::text, expected_hours::text, start_date, end_date, currency, billing_frequency, payment_terms_days, recurring_cadence, recurring_interval_days, recurring_next_date, renewal_reminder_days, status, created_at, updated_at';
export const CONTRACT_DECIMALS: DecimalColumns = {
  hourly_rate: 2,
  daily_rate: 2,
  fixed_amount: 2,
  monthly_retainer: 2,
  expected_hours: 2,
};
export const TIME_COLUMNS =
  'id, contract_id, entry_date, quantity::text, unit, description, is_billable, status, created_by, created_at, updated_at';
export const TIME_DECIMALS: DecimalColumns = { quantity: 2 };
export const BANK_COLUMNS =
  'id, name, account_type, institution, last_four, currency, status, created_at';
export const SHAREHOLDER_COLUMNS = 'id, name, status, created_at';
export const HOLDING_COLUMNS =
  'id, shareholder_id, share_class, class_is_voting, ownership_percentage::text, effective_from, effective_to';
export const HOLDING_DECIMALS: DecimalColumns = { ownership_percentage: 4 };
export const DOCUMENT_COLUMNS =
  'id, document_type, file_name, content_type, file_size, status, is_sensitive, tags, description, uploaded_by, created_at, updated_at';
export const CORPORATION_COLUMNS =
  'id, workspace_id, legal_name, operating_name, business_number, province, incorporation_date, fiscal_year_end_month, fiscal_year_end_day, timezone, functional_currency, status, address_line1, address_line2, city, postal_code, industry, website, reporting_preference, invoices_other_currencies, onboarding_steps';

export const OPENING_LINE_COLUMNS =
  'id, line_type, amount::text, bank_account_id, shareholder_id, memo';

export const TASK_COLUMNS =
  'id, title, description, task_type, assigned_to, due_date, priority, status, client_id, contract_id, remind_days_before, completed_at, source, created_by, created_at, updated_at';
