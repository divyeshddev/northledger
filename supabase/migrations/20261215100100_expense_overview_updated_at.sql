-- Phase 8: expose updated_at on expense_overview so a mobile client can sync incrementally (updatedSince). The column is appended last.
create or replace view public.expense_overview with (security_invoker = true) as
  select e.corporation_id, e.id, e.expense_date, e.description, e.supplier_id, s.name as supplier_name, e.category_id, k.name as category_name,
         e.amount_before_tax::text as amount_before_tax, e.tax_amount::text as tax_amount, e.total_amount::text as total_amount, e.tax_code,
         e.itc_eligible_percentage::text as itc_eligible_percentage, e.business_use_percentage::text as business_use_percentage,
         e.deductible_percentage::text as deductible_percentage, e.classification, e.personal_share_treatment, e.expense_amount::text as expense_amount,
         e.itc_amount::text as itc_amount, e.personal_amount::text as personal_amount, e.paid_by_type, e.paid_by_bank_account_id,
         e.paid_by_shareholder_id, e.charged_shareholder_id, e.review_status, e.status, e.notes, b.unpaid_balance::text as unpaid_balance,
         (select count(*) from public.expense_documents d where d.corporation_id = e.corporation_id and d.expense_id = e.id)::int as receipt_count,
         e.row_version, e.created_at, e.updated_at
  from public.expenses e join public.expense_categories k on k.corporation_id = e.corporation_id and k.id = e.category_id
  left join public.suppliers s on s.corporation_id = e.corporation_id and s.id = e.supplier_id
  join public.expense_balances b on b.corporation_id = e.corporation_id and b.expense_id = e.id;
