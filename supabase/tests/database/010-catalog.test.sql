-- Catalog tests: the shape of the database, not its data. These fail the build when a new table, function,
-- view or default privilege weakens the security model (docs/security/RLS-POLICIES.md §6, TENANT-ISOLATION §4).
begin;
select plan(49);

-- Schemas that hold our objects. (auth, storage, extensions, realtime, graphql, vault belong to Supabase.)
create temp table our_schemas(s text) on commit drop;
insert into our_schemas values ('public'), ('private'), ('ref'), ('audit'), ('platform'), ('ops'), ('workflow'), ('ledger');

-- 1. RLS enabled and forced on every table (partitions of the audit log included) ---------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname in (select s from our_schemas)
    and not (c.relrowsecurity and c.relforcerowsecurity)
$$, 'RLS is enabled and forced on every table in our schemas');

-- 2. every table is tagged (partitions inherit their parent's tag) ----------------------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition and n.nspname in (select s from our_schemas)
    and not exists (select 1 from ref.table_classes t where t.table_name = n.nspname || '.' || c.relname)
$$, 'every table has a ref.table_classes tag');
select is_empty($$
  select t.table_name from ref.table_classes t where to_regclass(t.table_name) is null
$$, 'every ref.table_classes row names a real table');

-- 3. anon holds no privilege on any of our tables, sequences or schemas' contents ------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'S') and n.nspname in (select s from our_schemas)
    and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
         or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'))
$$, 'anon has no privilege on any table, view or column');

-- 4. service_role holds no table privilege either (the server reaches data only through workflow.* functions)
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v') and n.nspname in (select s from our_schemas)
    and (has_table_privilege('service_role', c.oid, 'select, insert, update, delete, truncate, references, trigger')
         or has_any_column_privilege('service_role', c.oid, 'select, insert, update, references'))
$$, 'service_role has no privilege on any table or view in our schemas');

-- 5. authenticated: SELECT only, plus the column-level writes of the Phase 3 business tables (listed exactly) ------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v') and n.nspname in (select s from our_schemas)
    and has_table_privilege('authenticated', c.oid, 'insert, update, truncate, references, trigger')
$$, 'authenticated has no table-level INSERT/UPDATE/TRUNCATE/REFERENCES/TRIGGER anywhere');
select results_eq($$
  select c.relname::text collate "default" from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname in (select s from our_schemas)
    and has_table_privilege('authenticated', c.oid, 'delete') order by 1
$$, array['client_contacts', 'client_documents', 'contract_documents', 'time_entries'],
  'the only tables authenticated may DELETE from are contacts, document links and time entries (never financial rows)');
select results_eq($$
  select x from (select (c.relname::text || '.' || a.attname::text) collate "default" as x
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname in (select s from our_schemas) and c.relkind in ('r', 'p')
    and (has_column_privilege('authenticated', c.oid, a.attnum, 'update')
         or has_column_privilege('authenticated', c.oid, a.attnum, 'insert'))) q order by x
$$, array['bank_accounts.account_type', 'bank_accounts.corporation_id', 'bank_accounts.currency',
'bank_accounts.institution', 'bank_accounts.last_four', 'bank_accounts.name', 'bank_accounts.status',
'client_contacts.client_id', 'client_contacts.corporation_id', 'client_contacts.email',
'client_contacts.is_primary', 'client_contacts.name', 'client_contacts.phone', 'client_contacts.position',
'client_documents.client_id', 'client_documents.corporation_id', 'client_documents.document_id',
'clients.billing_address_line1', 'clients.billing_address_line2', 'clients.billing_city',
'clients.billing_country', 'clients.billing_postal_code', 'clients.billing_region', 'clients.company_name',
'clients.corporation_id', 'clients.currency', 'clients.email', 'clients.is_non_resident', 'clients.name',
'clients.notes', 'clients.payment_terms_days', 'clients.phone', 'clients.province_for_tax', 'clients.status',
'clients.tax_identifier', 'clients.website', 'contract_documents.contract_id',
'contract_documents.corporation_id', 'contract_documents.document_id', 'contracts.billing_frequency',
'contracts.billing_model', 'contracts.client_id', 'contracts.contract_number', 'contracts.contract_type',
'contracts.corporation_id', 'contracts.currency', 'contracts.daily_rate', 'contracts.description',
'contracts.end_date', 'contracts.expected_hours', 'contracts.fixed_amount', 'contracts.hourly_rate',
'contracts.monthly_retainer', 'contracts.payment_terms_days', 'contracts.recurring_cadence',
'contracts.recurring_interval_days', 'contracts.recurring_next_date', 'contracts.renewal_reminder_days',
'contracts.start_date', 'contracts.status', 'contracts.title', 'notifications.read_at', 'profiles.full_name',
'profiles.locale', 'profiles.timezone', 'shareholders.corporation_id', 'shareholders.name',
'shareholders.status', 'suppliers.corporation_id', 'suppliers.default_category_id', 'suppliers.default_tax_code', 'suppliers.email', 'suppliers.name', 'suppliers.notes',
'suppliers.phone', 'suppliers.status', 'suppliers.tax_number', 'suppliers.website',
'tasks.assigned_to', 'tasks.client_id', 'tasks.contract_id', 'tasks.corporation_id', 'tasks.description', 'tasks.due_date',
'tasks.priority', 'tasks.remind_days_before', 'tasks.status', 'tasks.task_type', 'tasks.title',
'time_entries.client_request_id', 'time_entries.contract_id', 'time_entries.corporation_id',
'time_entries.description', 'time_entries.entry_date', 'time_entries.is_billable', 'time_entries.quantity',
'time_entries.unit'],
  'the writable columns for authenticated are exactly: own profile fields, notification read_at and the listed business-record columns (never workspace_id, created_by, status of time, ids)');
select is_empty($$
  select 'invitations.token_hash' where has_column_privilege('authenticated', 'public.invitations', 'token_hash', 'select')
$$, 'invitations.token_hash is not readable by authenticated');
select is_empty($$
  select p.relname::text from pg_class p join pg_namespace n on n.oid = p.relnamespace
  where p.relispartition and n.nspname = 'audit'
    and has_table_privilege('authenticated', p.oid, 'select')
$$, 'audit partitions are not directly readable by authenticated (parent only)');

-- 6. functions callable by anon / authenticated / service_role are exactly the allowlist ------------------------
create temp table callable as
  select p.oid, n.nspname || '.' || p.proname as fn,
         has_function_privilege('anon', p.oid, 'execute') as anon,
         has_function_privilege('authenticated', p.oid, 'execute') as auth,
         has_function_privilege('service_role', p.oid, 'execute') as svc
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in (select s from our_schemas) and p.prokind = 'f';
select is_empty($$select fn from callable where anon$$, 'no function in our schemas is callable by anon');
select results_eq($$select fn collate "default" from callable where auth order by 1$$, array[
  'private.corporations_with', 'private.current_user_id', 'private.is_valid_timezone', 'private.my_workspaces',
  'private.visible_user_ids', 'private.workspaces_with',
  'public.accept_invitation', 'public.approve_support_access', 'public.cancel_workspace_deletion', 'public.change_member_role', 'public.close_workspace',
  'public.create_corporation', 'public.create_document', 'public.create_workspace', 'public.invite_member',
  'public.leave_workspace', 'public.remove_member', 'public.request_workspace_deletion', 'public.revoke_invitation', 'public.revoke_support_access',
  'public.save_opening_balances', 'public.set_gst_method', 'public.set_gst_registration', 'public.set_member_scope',
  'public.set_numbering_format', 'public.set_onboarding_step', 'public.set_payroll_settings', 'public.set_shareholding', 'public.transfer_ownership',
  'public.update_corporation_settings', 'public.update_document', 'public.update_workspace', 'public.workspace_deletion_status', 'public.workspace_support_access'
], 'the functions callable by authenticated are exactly the allowlist (policy helpers + user RPCs)');
select results_eq($$select fn collate "default" from callable where svc order by 1$$, array[
  'workflow.admin_job_runs', 'workflow.admin_tenants', 'workflow.advance_contract_recurrence', 'workflow.advisory_facts', 'workflow.allocate_payment', 'workflow.apply_credit_note',
  'workflow.approve_payroll_run', 'workflow.attach_expense_receipt', 'workflow.bulk_categorize_expenses', 'workflow.cancel_dividend',
  'workflow.claim_subscription_sync', 'workflow.close_fiscal_year', 'workflow.complete_subscription_sync', 'workflow.create_account', 'workflow.declare_dividend', 'workflow.delete_expense_draft',
  'workflow.delete_invoice_draft', 'workflow.delete_mileage_log', 'workflow.delete_payroll_run_draft', 'workflow.erase_workspace', 'workflow.export_manifest', 'workflow.export_rows', 'workflow.file_gst_hst_period',
  'workflow.finalize_document', 'workflow.generate_fiscal_year', 'workflow.generate_gst_hst_periods', 'workflow.get_stripe_customer', 'workflow.gst_hst_period_lines',
  'workflow.gst_hst_threshold_data', 'workflow.gst_hst_worksheet_data', 'workflow.idempotency_begin', 'workflow.idempotency_finish', 'workflow.import_clients', 'workflow.issue_credit_note', 'workflow.issue_invoice',
  'workflow.lapse_overdue_subscriptions', 'workflow.lock_period', 'workflow.log_auth_event', 'workflow.log_report_export', 'workflow.mark_invoice_sent', 'workflow.mark_workspace_storage_purged', 'workflow.pay_expense', 'workflow.pay_payroll_run',
  'workflow.post_adjustment', 'workflow.post_expense', 'workflow.post_opening_balances', 'workflow.rate_limit_hit', 'workflow.record_bank_transfer',
  'workflow.record_gst_hst_payment', 'workflow.record_other_income', 'workflow.record_payment', 'workflow.record_payroll_remittance',
  'workflow.refund_unapplied', 'workflow.register_device', 'workflow.reimburse_mileage', 'workflow.relock_period', 'workflow.reopen_fiscal_year', 'workflow.report_balances', 'workflow.report_general_ledger', 'workflow.report_monthly_pl', 'workflow.reverse_payroll_run',
  'workflow.revert_import', 'workflow.review_employee_ei', 'workflow.review_expense', 'workflow.review_payroll_run', 'workflow.review_write_off', 'workflow.revoke_device', 'workflow.run_workspace_deletions',
  'workflow.save_credit_note_draft', 'workflow.save_employee', 'workflow.save_expense_category', 'workflow.save_expense_draft',
  'workflow.save_invoice_draft', 'workflow.save_mileage_log', 'workflow.save_payroll_profile', 'workflow.save_payroll_run', 'workflow.save_stripe_customer', 'workflow.save_vehicle',
  'workflow.settle_dividend', 'workflow.shareholder_loan_action', 'workflow.staff_identity', 'workflow.staff_request_support_access', 'workflow.stripe_customer_workspace', 'workflow.stripe_event_processed', 'workflow.support_workspace_summary', 'workflow.sync_deletions', 'workflow.unlock_period', 'workflow.update_account',
  'workflow.update_dividend_records', 'workflow.void_expense', 'workflow.void_invoice', 'workflow.void_payment', 'workflow.workspace_billing_usage', 'workflow.workspace_erasure_due', 'workflow.workspace_storage_paths', 'workflow.workspace_subscription_ids', 'workflow.write_off_invoice',
  'workflow.year_end_checklist'
], 'the functions callable by service_role are exactly the allowlisted workflow functions (2a: 3, 2b: 6, Phase 4: 35, Phase 5: 22, Phase 6: 3, Phase 7: 8, Phase 8: 4, export: 2, import: 2, Phase 9: 1, deletion: 6, support access: 4)');
select is_empty($$
  select c.fn from callable c join pg_proc p on p.oid = c.oid
  where c.auth and exists (select 1 from unnest(p.proargnames) a where a ilike '%actor%')
$$, 'no function with an actor parameter is executable by authenticated');

-- 7. every definer function: search_path pinned, owned by the least-privilege role -----------------------------
select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in (select s from our_schemas) and p.prosecdef
    and not coalesce('search_path=""' = any (p.proconfig), false)
$$, 'every SECURITY DEFINER function pins search_path to the empty string');
select results_eq($$
  select (n.nspname || '.' || p.proname) collate "default" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in (select s from our_schemas) and p.prosecdef
    and pg_get_userbyid(p.proowner) not in ('nl_definer', 'nl_workflow') order by 1
$$, array['private.mfa_factor_state', 'private.verified_email_of', 'workflow.erase_workspace'],
  'the only definer functions owned by postgres are the two single-purpose readers of auth.* (verified email, MFA factor age) and the workspace eraser, which must get past the append-only triggers');
select is_empty($$
  select r.rolname::text from pg_roles r where r.rolname in ('nl_definer', 'nl_workflow') and (r.rolbypassrls or r.rolsuper or r.rolcanlogin)
$$, 'nl_definer and nl_workflow are NOLOGIN, non-superuser and do not bypass RLS');
select is_empty($$
  select n.nspname from pg_namespace n where n.nspname in (select s from our_schemas)
    and (has_schema_privilege('nl_definer', n.oid, 'create') or has_schema_privilege('nl_workflow', n.oid, 'create'))
$$, 'the function-owner roles do not keep CREATE on any schema');

-- 8. default privileges: a new object in each of our schemas starts with NO execute for any API role ----------
create function pg_temp.default_privilege_probe() returns setof text language plpgsql as $$
declare s text;
begin
  for s in select * from our_schemas loop
    execute format('create function %I.zz_probe() returns int language sql as ''select 1''', s);
    if has_function_privilege('anon', format('%I.zz_probe()', s), 'execute')
       or has_function_privilege('authenticated', format('%I.zz_probe()', s), 'execute')
       or has_function_privilege('service_role', format('%I.zz_probe()', s), 'execute')
       or has_function_privilege('public', format('%I.zz_probe()', s), 'execute') then
      return next s;
    end if;
    execute format('drop function %I.zz_probe()', s);
  end loop;
end $$;
select is_empty($$select * from pg_temp.default_privilege_probe()$$,
  'a new function in any of our schemas is executable by no API role and not by PUBLIC (default EXECUTE revoked)');
create table public.zz_probe_table (id int);
select is_empty($$
  select 1 where has_table_privilege('anon', 'public.zz_probe_table', 'select, insert, update, delete, truncate')
              or has_table_privilege('authenticated', 'public.zz_probe_table', 'select, insert, update, delete, truncate')
              or has_table_privilege('service_role', 'public.zz_probe_table', 'select, insert, update, delete, truncate')
$$, 'a new table in public starts with no privilege for any API role');

-- 9. views are security_invoker ---------------------------------------------------------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('v', 'm') and n.nspname in (select s from our_schemas)
    and not coalesce('security_invoker=true' = any (c.reloptions), false)
$$, 'every view in our schemas is security_invoker');

-- 10. workflow-only tables carry no write grant; draftable tables carry the guard trigger ----------------------
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.class = 'workflow_only' and has_any_column_privilege('authenticated', t.table_name::regclass, 'insert, update')
$$, 'workflow_only tables have no INSERT/UPDATE grant for authenticated');
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.class = 'draftable' and not exists (
    select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
      and g.tgfoid = 'private.guard_financial_transition'::regproc)
$$, 'draftable tables carry private.guard_financial_transition');

-- 11. policy columns have a leading index ----------------------------------------------------------------------
select is_empty($$
  with needs(tbl, col) as (values
    ('public.corporation_members', 'user_id'), ('public.corporation_members', 'workspace_id'),
    ('public.workspace_members', 'user_id'), ('public.workspace_members', 'workspace_id'),
    ('public.invitations', 'workspace_id'), ('public.invitation_corporations', 'workspace_id'),
    ('public.notifications', 'user_id'), ('public.documents', 'corporation_id'),
    ('audit.audit_logs', 'workspace_id'), ('audit.audit_logs', 'corporation_id'), ('audit.audit_logs', 'actor_user_id'),
    ('ledger.accounts', 'corporation_id'), ('ledger.fiscal_years', 'corporation_id'), ('ledger.fiscal_periods', 'corporation_id'),
    ('ledger.period_lock_events', 'corporation_id'), ('ledger.fiscal_year_closings', 'corporation_id'),
    ('ledger.journal_entries', 'corporation_id'), ('ledger.journal_lines', 'corporation_id'),
    ('public.clients', 'corporation_id'), ('public.client_contacts', 'corporation_id'), ('public.contracts', 'corporation_id'),
    ('public.suppliers', 'corporation_id'), ('public.tasks', 'corporation_id'), ('public.time_entries', 'corporation_id'), ('public.shareholders', 'corporation_id'),
    ('public.shareholdings', 'corporation_id'), ('public.bank_accounts', 'corporation_id'),
    ('public.corporation_gst_registrations', 'corporation_id'), ('public.corporation_gst_methods', 'corporation_id'),
    ('public.corporation_payroll_settings', 'corporation_id'), ('public.client_documents', 'corporation_id'),
    ('public.contract_documents', 'corporation_id'), ('public.opening_balance_sets', 'corporation_id'),
    ('public.opening_balance_lines', 'corporation_id'))
  select tbl || '.' || col from needs n where not exists (
    select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where i.indrelid = n.tbl::regclass and a.attname = n.col)
$$, 'every column used by a policy is the leading column of an index');

-- 12. Realtime publishes none of our tables (spike 6; revisit table by table if Realtime is ever used) --------
select is_empty($$
  select schemaname || '.' || tablename from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname in (select s from our_schemas)
$$, 'no table in our schemas is in the supabase_realtime publication');

-- 13. storage: the documents bucket is private and only SELECT is granted to authenticated -----------------------
select results_eq($$
  select (polname::text || ':' || polcmd::text) collate "default" from pg_policy where polrelid = 'storage.objects'::regclass order by 1
$$, array['documents_bucket_read:r'], 'storage.objects has exactly one policy: SELECT for the documents bucket');
select results_eq($$
  select (public::text || ':' || file_size_limit::text || ':' || array_to_string(allowed_mime_types, ',')) collate "default"
  from storage.buckets where id = 'documents'
$$, array['false:10485760:application/pdf,image/jpeg,image/png'], 'the documents bucket is private with a size and MIME allowlist');

-- 14. ledger (Phase 2b): the single write path, immutability and the registry ---------------------------------------
-- every function in schema ledger, and every workflow function added in 2b, is owned by nl_workflow (the guard identity)
select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'ledger' or p.proname in ('lock_period', 'unlock_period', 'relock_period', 'close_fiscal_year',
         'reopen_fiscal_year', 'generate_fiscal_year', 'guard_period_locked', 'current_actor'))
    and n.nspname in ('ledger', 'workflow', 'private') and pg_get_userbyid(p.proowner) <> 'nl_workflow'
$$, 'every ledger function and 2b workflow function is owned by nl_workflow');
-- nobody but the owner can execute anything in schema ledger
select is_empty($$
  select c.fn from callable c where c.fn like 'ledger.%' and (c.anon or c.auth or c.svc)
$$, 'no function in schema ledger is executable by an API role');
-- append-only tables: row triggers for update/delete AND a truncate trigger; nl_workflow holds no UPDATE/DELETE/TRUNCATE
select is_empty($$
  with t(tbl) as (values ('ledger.journal_entries'), ('ledger.journal_lines'), ('ledger.period_lock_events'), ('ledger.fiscal_year_closings'))
  select tbl from t where
    not exists (select 1 from pg_trigger g where g.tgrelid = tbl::regclass and not g.tgisinternal
                and g.tgfoid = 'ledger.block_mutation'::regproc and (g.tgtype & 16) = 16 and (g.tgtype & 8) = 8 and (g.tgtype & 1) = 1)
    or not exists (select 1 from pg_trigger g where g.tgrelid = tbl::regclass and not g.tgisinternal
                and g.tgfoid = 'ledger.block_mutation'::regproc and (g.tgtype & 32) = 32)
$$, 'journal entries, lines, lock events and closings have update/delete row triggers and a truncate trigger');
select is_empty($$
  with t(tbl) as (values ('ledger.journal_entries'), ('ledger.journal_lines'), ('ledger.period_lock_events'), ('ledger.fiscal_year_closings'))
  select tbl from t where has_table_privilege('nl_workflow', tbl, 'update, delete, truncate')
$$, 'nl_workflow cannot update, delete or truncate any append-only ledger table');
select is_empty($$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'ledger' and c.relkind = 'r'
    and has_table_privilege('nl_definer', c.oid, 'select, insert, update, delete, truncate')
$$, 'nl_definer (the membership functions) holds no privilege on any ledger table');
-- every workflow_only ledger table carries a write-identity guard
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.table_name like 'ledger.%' and t.class = 'workflow_only' and not exists (
    select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
      and g.tgfoid = 'private.guard_workflow_only'::regproc)
$$, 'every workflow_only ledger table carries private.guard_workflow_only');
-- the registry: every source type has a verifier that exists, has the agreed signature, and is not callable by API roles
select is_empty($$
  select s.source_type from ledger.posting_sources s
  where s.verifier::oid is null
     or (select pg_get_function_identity_arguments(s.verifier::oid::regproc)) is distinct from
        'p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb'
     or (select p.prorettype from pg_proc p where p.oid = s.verifier::oid) <> 'void'::regtype
     or has_function_privilege('anon', s.verifier::oid, 'execute') or has_function_privilege('authenticated', s.verifier::oid, 'execute')
     or has_function_privilege('service_role', s.verifier::oid, 'execute')
$$, 'every registered source_type has a verifier with the agreed signature that no API role can execute');
select results_eq($$select source_type::text collate "default" from ledger.posting_sources order by 1$$,
  array['bank_transfer','credit_note','credit_note_application','dividend','expense','expense_payment','fiscal_year_closing','gst_hst_payment','gst_hst_period','invoice','invoice_write_off','mileage_reimbursement','opening_balance_set','other_income','payment','payment_allocation','payroll_remittance','payroll_run','refund','shareholder_loan_transaction'], 'the registry holds exactly the sources registered by migrations (2b: the year-end close; Phase 4: invoices, credit notes, payments, expenses, bill payments, other income, transfers, shareholder loan; Phase 5: payroll runs, payroll remittances, dividends, GST/HST returns and payments)');
-- the only columns nl_workflow may update on the structural ledger tables (status moves; never dates or identity)
select results_eq($$
  select (c.relname::text || '.' || a.attname::text) collate "default"
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where c.relnamespace = 'ledger'::regnamespace and c.relkind = 'r' and has_column_privilege('nl_workflow', c.oid, a.attnum, 'update')
  order by 1
$$, array['accounts.gifi_code', 'accounts.gifi_code_when_credit', 'accounts.gifi_code_when_debit', 'accounts.is_active', 'accounts.name',
          'fiscal_periods.lock_reason', 'fiscal_periods.lock_source', 'fiscal_periods.locked_at', 'fiscal_periods.locked_by',
          'fiscal_periods.status', 'fiscal_years.closed_at', 'fiscal_years.closed_by', 'fiscal_years.closing_entry_id', 'fiscal_years.status'],
  'nl_workflow can update only the lock and close columns of fiscal periods and years, and (Phase 4) the name, active flag and GIFI codes of an account');

-- detective control for the one bypass that exists outside the model: the maintenance role can disable triggers (LEDGER-LIMITATIONS)
select is_empty($$
  select g.tgrelid::regclass::text || '.' || g.tgname from pg_trigger g join pg_class c on c.oid = g.tgrelid
  where c.relnamespace = 'ledger'::regnamespace and not g.tgisinternal and g.tgenabled <> 'O'
$$, 'every trigger on every ledger table is enabled (a disabled immutability or balance trigger fails the build)');

-- 14. Phase 3: the period guard registry (Fable Review 12/13) -------------------------------------------------------------
-- A "dated posting source" is a table whose ref.table_classes row names its posting date column. Every such table must carry
-- private.guard_period_locked on exactly that column, and every `draftable` (financial source) table must name one. time_entries
-- is deliberately absent: time is not a posting source and an edit to unbilled time in a locked month must stay possible (D-79).
create function pg_temp.unguarded_posting_tables() returns setof text language sql as $f$
  select t.table_name::text from ref.table_classes t
  where t.posting_date_column is not null
    and not exists (
      select 1 from pg_trigger g
      where g.tgrelid = t.table_name::regclass and not g.tgisinternal
        and g.tgfoid = 'private.guard_period_locked'::regproc
        and (string_to_array(encode(g.tgargs, 'escape'), '\000'))[1] = t.posting_date_column)
$f$;
select is_empty($$select pg_temp.unguarded_posting_tables()$$,
  'every dated posting source named in the registry carries private.guard_period_locked on its date column');
select is_empty($$
  select t.table_name from ref.table_classes t where t.class = 'draftable' and t.posting_date_column is null
$$, 'every draftable (financial source) table names its posting date column in the registry');
select isnt_empty($$select 1 from ref.table_classes where posting_date_column is not null$$,
  'the registry is not vacuous: opening_balance_sets is the first dated posting source');
-- the check can fail: a registered table WITHOUT the guard is found, a guarded one is not
create table public.zz_dated (id uuid primary key, corporation_id uuid, issue_date date);
insert into ref.table_classes (table_name, class, posting_date_column) values ('public.zz_dated', 'draftable', 'issue_date');
select results_eq($$select pg_temp.unguarded_posting_tables()$$, array['public.zz_dated'],
  'a dated table registered without the period guard is caught by the check (the check can fail)');
create trigger zz_guard before insert or update on public.zz_dated
  for each row execute function private.guard_period_locked('issue_date');
select is_empty($$select pg_temp.unguarded_posting_tables()$$, 'and passes once the guard is attached');
create trigger zz_guard2 before insert on public.zz_dated for each row execute function private.guard_period_locked('id');
update ref.table_classes set posting_date_column = 'corporation_id' where table_name = 'public.zz_dated';
select results_eq($$select pg_temp.unguarded_posting_tables()$$, array['public.zz_dated'],
  'a guard on a different column than the registered one does not count');
delete from ref.table_classes where table_name = 'public.zz_dated';
drop table public.zz_dated;

-- 15. Phase 3: every tenant table keeps the composite tenant keys and guards -------------------------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname in ('public', 'ledger') and c.relname <> 'corporations'
    and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'corporation_id' and not a.attisdropped)
    and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped)
    and not exists (
      select 1 from pg_constraint k
      where k.conrelid = c.oid and k.contype = 'f' and k.confrelid = 'public.corporations'::regclass
        and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
             where a.attrelid = c.oid and a.attnum = any (k.conkey)) = array['corporation_id', 'workspace_id'])
$$, 'every table with workspace_id and corporation_id has the composite foreign key (workspace_id, corporation_id) to corporations');
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.class in ('tenant_business', 'draftable') and t.table_name like 'public.%'
    and not exists (select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
                    and g.tgfoid = 'private.reject_tenant_column_change'::regproc)
$$, 'every tenant business table refuses a change of workspace_id, corporation_id or id');
select is_empty($$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname = 'public' and c.relname not in ('profiles', 'notifications')
    and (has_any_column_privilege('authenticated', c.oid, 'insert') or has_any_column_privilege('authenticated', c.oid, 'update')
         or has_table_privilege('authenticated', c.oid, 'delete'))
    and (not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal and g.tgfoid = 'private.audit_row'::regproc)
      or not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal and g.tgfoid = 'private.stamp_actor'::regproc)
      or not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal
                     and g.tgfoid = 'private.set_workspace_from_corporation'::regproc))
$$, 'every table authenticated can write is audited, actor-stamped and gets its workspace_id from the corporation');
select is_empty($$
  select c.relname::text || ':' || cmd.k from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('insert'), ('update'), ('delete')) cmd(k)
  where c.relkind = 'r' and n.nspname = 'public' and c.relname not in ('profiles', 'notifications')
    and ((cmd.k = 'insert' and has_any_column_privilege('authenticated', c.oid, 'insert'))
      or (cmd.k = 'update' and has_any_column_privilege('authenticated', c.oid, 'update'))
      or (cmd.k = 'delete' and has_table_privilege('authenticated', c.oid, 'delete')))
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polcmd = case cmd.k when 'insert' then 'a' when 'update' then 'w' else 'd' end
                    and (cmd.k = 'delete' or p.polwithcheck is not null) and 'authenticated'::regrole::oid = any (p.polroles))
$$, 'every write privilege of authenticated on a business table has its RLS policy (with a WITH CHECK for insert and update)');
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.table_name in ('public.clients', 'public.suppliers', 'public.contracts')
    and not exists (select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
                    and g.tgfoid = 'private.guard_archive'::regproc)
$$, 'clients, suppliers and contracts carry the archive guard (record.archive is a separate capability)');
select ok(exists (select 1 from pg_constraint k where k.conrelid = 'ledger.journal_lines'::regclass and k.contype = 'f'
                  and k.confrelid = 'public.shareholders'::regclass
                  and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
                       where a.attrelid = k.conrelid and a.attnum = any (k.conkey)) = array['corporation_id', 'shareholder_id']),
  'journal_lines.shareholder_id has its composite foreign key to shareholders');

select * from finish();
rollback;
