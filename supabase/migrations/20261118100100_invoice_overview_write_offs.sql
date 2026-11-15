-- The invoice read model gains the written-off amount (same columns, one appended).
create or replace view public.invoice_overview with (security_invoker = true) as
  select i.corporation_id, i.id, i.client_id, c.name as client_name, i.contract_id, i.invoice_number, i.status, b.derived_status,
         i.issue_date, i.due_date, i.service_period_start, i.service_period_end, i.payment_terms_days, i.place_of_supply_province,
         i.subtotal::text as subtotal, i.tax_total::text as tax_total, i.total::text as total, b.paid::text as paid, b.credited::text as credited,
         b.balance::text as balance, i.notes, i.sent_at, i.issued_at, i.voided_at, i.void_reason, i.row_version, i.created_at, i.updated_at,
         b.written_off::text as written_off
  from public.invoices i join public.clients c on c.corporation_id = i.corporation_id and c.id = i.client_id
  join public.invoice_balances b on b.corporation_id = i.corporation_id and b.invoice_id = i.id;
