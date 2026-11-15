# NorthLedger — Database Schema

**Status: Phase 0 draft v0.2, with Phase 2a overrides noted in [brackets] below; the deployed truth for identity, tenancy, audit and storage is `supabase/migrations/` and `docs/security/RLS-POLICIES.md`.** PostgreSQL (Supabase). Spec Part 18 and "Added in v2" are the baseline; this document resolves every listed issue (section 9).

## 1. Conventions

- Schemas: see the **schema exposure table** (§1.1). Rule (Supabase docs, 2026-11-13): functions are executable by every role by default ("New functions are callable by every role"), and `SECURITY DEFINER` functions in an exposed schema are callable over the Data API. Therefore **every schema gets `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role`** and each callable function is granted explicitly; a catalog pgTAP test fails the build on any function whose grants are not in an allowlist.
- Ownership/BYPASSRLS: Supabase's RLS guide states the `service_role` has `bypassrls`, and (fetch-tool paraphrase, verify wording) that definer functions skip RLS when their owner can — on Supabase that is `postgres`. **Consequence: `FORCE ROW LEVEL SECURITY` gives no protection against code running as `postgres`**, so we do not rely on it. We enable RLS on all tenant tables (and keep FORCE as hygiene for non-bypass owners) and design every definer function to authorize explicitly inside its body. Whether a dedicated non-bypass owner role can be created on Supabase is a Phase 2 spike.
- Keys: `id uuid default gen_random_uuid()`. PostgreSQL 18 has a native `uuidv7()` (docs source-checked 2026-11-13); which major Supabase provisions for new projects is UNVERIFIED, so UUIDv7 is a Phase 1/2 decision, not assumed. Simple tables: `PRIMARY KEY (id)` + `UNIQUE (corporation_id, id)`. **Ledger tables use `PRIMARY KEY (corporation_id, id)`** so partitioning later needs no key change (Fable M1).
- **Client-generated idempotency** (Fable H8): every table a mobile/offline client can create (expenses, documents, mileage_logs, time_entries, payments, other_income) has `client_request_id uuid` with `UNIQUE (corporation_id, client_request_id) WHERE client_request_id IS NOT NULL`. A retry after any delay returns the existing row, independent of the 30-day HTTP idempotency store.
- **Change sequence** (Fable M4): every tenant table has `change_seq bigint` set by a trigger from `ops.corporation_change_counters(corporation_id, last_seq)` (one counter row per corporation; contention is acceptable at contractor-scale write rates, measured in Phase 2). `updated_since` is `change_seq > :cursor`, not a timestamp. Link-table inserts/deletes and allocations also bump the parent document's `change_seq`, so derived status changes (paid/overdue-driving allocations, time-entry links) reach clients. Tombstones for deleted link rows are a `change_log (corporation_id, change_seq, entity, entity_id, op)` table.
- **Every tenant table** has: `workspace_id uuid not null`, `corporation_id uuid not null`, `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` (trigger), and `created_by`/`updated_by uuid` where users edit.
- **Composite tenant keys.** `corporations` has `UNIQUE (workspace_id, id)`. Every tenant table has `FOREIGN KEY (workspace_id, corporation_id) REFERENCES corporations (workspace_id, id)` and `UNIQUE (corporation_id, id)`. Every child → parent FK is `FOREIGN KEY (corporation_id, parent_id) REFERENCES parent (corporation_id, id)`. A child can therefore never reference a parent in another corporation, and a corporation can never carry a foreign `workspace_id`.
- Money: **`numeric(19,2)` for all document and ledger amounts** (Fable R2 M4; tax is computed per tax-code group and allocated to lines by largest remainder, so no 4-dp intermediates are stored), rates/FX `numeric(19,8)`, percentages `numeric(7,4)` with `CHECK (0 ≤ x ≤ 100)` unless noted. Currency `char(3)` with `CHECK (currency ~ '^[A-Z]{3}$')`. Dates: `date` for business dates, `timestamptz` for events.
- Enums: Postgres enum types for closed sets that RLS or ledger logic depends on (`member_role`, `period_status`, `entry_status`); `text` + `CHECK` for sets expected to grow (document types, tax codes).
- Status/soft-delete: no user hard deletes of financial rows. `status` columns carry `draft|active|archived|void` as appropriate; **no `deleted_at` on ledger or financial documents** (they are voided/reversed). Non-financial rows (tasks, notifications, tags) may be archived. `updated_since` sync relies on `updated_at` + status tombstones.
- Row version: `row_version int not null default 1` (incremented by trigger) on documents that workflows act on (invoice, expense, payroll_run, dividend, etc.) for optimistic concurrency in workflow RPCs.
- JSONB only for: `settings`, `metadata`, `recurring_settings`, `tax_settings`, `rule configuration`, `entitlements` — never for anything queried, reported or used in authorization.
- Every FK column used in RLS or joins is indexed with `corporation_id` leading.

### 1.1 Schema exposure (Fable H2)

| Schema | Contents | Exposed via Data API | USAGE | EXECUTE (functions) |
|---|---|---|---|---|
| `public` | tenant tables, `security_invoker` report views, **user-callable** RPCs (actor = the verified claim subject via `private.current_user_id()`, no actor parameter) | yes | anon: schema USAGE only (no object grants); authenticated: yes | only allowlisted RPCs → `authenticated` [Phase 2a: 16 RPCs, pinned by the catalog test] |
| `workflow` | server-called workflow RPC wrappers (take `p_actor_user_id`, `p_corporation_id`) | yes (required: the server calls via PostgREST with the secret key) | service_role only | `service_role` only |
| `ledger` | accounts, fiscal years/periods, journal tables, `post_entry`, `trial_balance` view | **no** | **`authenticated` (policies and `security_invoker` views need it; every table's policy limits rows) and `nl_workflow`** | `post_entry` owner-only (`nl_workflow`; called by `workflow.*` definer wrappers); nothing else executable by an API role |
| `private` | RLS helpers (`corporations_with`, `workspaces_with`, `current_actor`, `safe_uuid`), sync triggers | no | `authenticated` (needed to evaluate policies), no anon | helpers → `authenticated` only (stable, read-only) |
| `audit` | `audit_logs`, `audit.log()` | no | owner | definer writer only; tenant read through `public.audit_log_view` (security_invoker) |
| `ref` | global reference/rule tables, `role_capabilities` | no (read via `public` views) | `authenticated` SELECT only | none |
| `platform` | staff, support grants | no | none for tenants | `platform.*` definer RPCs check aal2 + staff row |
| `support` | audited support read RPCs | yes, **staff-gated**: `authenticated` + staff check inside, never a tenant path | authenticated | verifies live grant inside; revoked from non-staff by internal check and catalog allowlist |
| `ops` | `job_runs`, `job_queue`, change counters, rate-limit store | no | service_role | service_role |
| `storage`, `auth`, `vault` | Supabase-managed | per Supabase | — | — |

**[Phase 2a, D-50]** The exposed list is `[api] schemas` in `supabase/config.toml` (local; hosted: project Data API settings, unverified). In 2a the live list is exactly `public, workflow` (`graphql_public` removed; `support` is added with the admin panel in Phase 7). `tests/integration/src/stack-and-claims.test.ts` asserts it over HTTP.

## 2. Entity-relationship diagram (core)

```mermaid
erDiagram
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ corporations : has
  workspaces ||--o{ invitations : issues
  workspace_members ||--o{ corporation_members : grants
  corporations ||--o{ corporation_members : scopes
  corporations ||--o{ shareholders : has
  shareholders ||--o{ shareholdings : holds
  corporations ||--o{ fiscal_years : has
  fiscal_years ||--o{ fiscal_periods : contains
  corporations ||--o{ clients : has
  clients ||--o{ client_contacts : has
  clients ||--o{ contracts : has
  contracts ||--o{ time_entries : records
  clients ||--o{ invoices : billed
  invoices ||--o{ invoice_lines : has
  time_entries }o--o| invoice_lines : billed_on
  invoices ||--o{ payment_allocations : settled_by
  payments ||--o{ payment_allocations : applies
  invoices ||--o{ credit_notes : corrected_by
  credit_notes ||--o{ credit_note_lines : has
  credit_notes ||--o{ credit_note_applications : applied
  corporations ||--o{ suppliers : has
  suppliers ||--o{ expenses : supplies
  expenses ||--o{ expense_receipts : evidenced_by
  documents ||--o{ expense_receipts : file
  expenses ||--o| capital_assets : capitalised_as
  corporations ||--o{ bank_accounts : has
  bank_accounts ||--o{ bank_transactions : imports
  bank_accounts ||--o| accounts : ledger_account
  accounts ||--o{ journal_lines : posted_to
  journal_entries ||--|{ journal_lines : has
  fiscal_periods ||--o{ journal_entries : contains
  journal_entries ||--o| journal_entries : reverses
  shareholders ||--o{ dividends : receives
  employees ||--o{ payroll_run_items : paid
  payroll_runs ||--o{ payroll_run_items : has
  gst_hst_periods ||--o{ journal_entries : filed_via
  vehicles ||--o{ mileage_logs : trips
```

## 3. Identity, workspace and access

| Table | Columns (beyond conventions) | Constraints / notes |
|---|---|---|
| `profiles` | `id uuid PK = auth.users.id`, `full_name`, `email`, `avatar_url`, `timezone`, `locale` | Created by trigger on `auth.users`; `email` is a display copy, **never** used for authorization. RLS: own row only (+ co-members' display name through a view `workspace_people`). |
| `workspaces` | `name`, `slug unique`, `status (active,suspended,closed)`, `settings jsonb` | **No `owner_user_id`** (Fable M2: one fact once). The owner is the single `workspace_members` row with `role='owner'`, enforced by `UNIQUE (workspace_id) WHERE role='owner' AND status='active'`; transfer is an owner-only workflow that swaps two rows atomically. |
| `workspace_members` | `workspace_id`, `user_id`, `role member_role`, `corporation_scope ('all','selected')`, `joined_at`, `status (active,removed)` | `UNIQUE (workspace_id,user_id)`. **No invitation state here.** Roles: `owner,admin,bookkeeper,accountant,viewer`. `removed` rows kept for audit; data access depends on `corporation_members` presence. Workspace-level capabilities (members, billing, workspace settings, null-corporation rows) are evaluated from this table via `private.workspaces_with(capability)` (Fable H5), because a new workspace has no corporations yet. |
| `corporation_members` | `workspace_id`, `corporation_id`, `user_id`, `workspace_member_id`, `role member_role` | **[Phase 2a, D-59: no per-corporation lower role; `role` always equals the workspace role, kept in step by a composite FK with `ON UPDATE CASCADE`.]** **One role column** (Fable M2; `role_override` dropped). `role` = the member's workspace role, unless the owner explicitly grants a *lower* role for that corporation (set by the definer function only; CHECK in the function that it never exceeds the workspace role, accountant seats excepted). `UNIQUE (corporation_id,user_id)`. Maintained **only** by `private.sync_corporation_members()` triggers/functions; index `(user_id, corporation_id)` and `(corporation_id, user_id)`. |
| `invitations` | `workspace_id`, `email citext`, `role`, `corporation_ids uuid[]` (→ normalised to `invitation_corporations`), `token_hash bytea`, `expires_at`, `accepted_at`, `invited_by`, `status (pending,accepted,revoked,expired)` | Token = 32 random bytes shown once; only SHA-256 stored; single use; acceptance requires an authenticated user whose **verified** email matches (or explicit owner-approved mismatch). Rate limited. `UNIQUE (workspace_id, email) WHERE status='pending'`. |
| `invitation_corporations` | `invitation_id`, `corporation_id` | Composite FK to `corporations (workspace_id,id)`. |
| `corporations` | `workspace_id`, `legal_name`, `operating_name`, `business_number`, `jurisdiction`, `province`, `incorporation_date`, `fiscal_year_end_month smallint`, `fiscal_year_end_day smallint`, `timezone`, `functional_currency char(3) default 'CAD'`, `address_*` (columns), `status` | **Replaces** `accounting_method`/`gst_*` columns with dated child tables (below). `fiscal_year_start/end` as stored dates are dropped; fiscal years are *derived* from month/day. `business_number` / GST/HST number are **not** column-encrypted: pgsodium is "pending deprecation" per Supabase docs and no official column-encryption guidance exists (source-checked 2026-11-13); they print on invoices anyway. Protection = RLS + capability checks, excluded from logs/analytics/error events (Fable L3 accepted). Vault is used only for secrets. |
| `corporation_gst_registrations` | `registered bool`, `gst_hst_number`, `effective_from`, `effective_to`, `filing_frequency (monthly,quarterly,annual)`, `fiscal_year_basis` | Exclusion constraint prevents overlapping ranges per corporation. |
| `corporation_gst_methods` | `method (regular,quick)`, `effective_from` (must equal a reporting-period start; CHECK via trigger) | Method is looked up **by document date**; changes are never mid-period. |
| `corporation_payroll_settings` | `payroll_account_status`, `remitter_type (regular,quarterly,accelerated_1,accelerated_2)`, `effective_from` | Dated. |

## 4. Reference and rule tables (global; tenants read, only platform migrations/admin function write)

`ref.tax_rule_versions` (spec table, kept): `id, jurisdiction, tax_year, rule_type, configuration jsonb, source_url, effective_from, effective_to, verified_at, verification_status ('verified','model_extracted','unverified'), approval_status ('draft','approved','retired'), version int`, **EXCLUDE** overlapping `(jurisdiction, rule_type)` approved ranges.
`ref.tax_jurisdictions` (province rates by effective date), `ref.vehicle_rate_rules`, `ref.gifi_codes (code, description, section, source_revision)`, `ref.place_of_supply_rules`, `ref.statutory_deadline_rules`.
Seed data is loaded only by migrations; tenants have `SELECT` only. Every calculated figure shown to a user stores `rule_version_id` in the snapshot (e.g. `gst_hst_periods`, quick-method entries).

## 5. Business tables (all carry the tenant columns and composite FKs)

**shareholders** (identity; Fable H7): `name`, `employee_id null` (non-null = also an employee; Fable R2 L1: no separate boolean), `ledger_account_id` (its **one** shareholder-loan account, created once, FK `(corporation_id, ledger_account_id)`), `status`. **shareholdings** (dated holdings): `shareholder_id`, `share_class`, `class_is_voting`, `ownership_percentage numeric(7,4)`, `effective_from`, `effective_to`; EXCLUDE overlap per `(shareholder_id, share_class)`. A percentage change adds a shareholdings row; the loan account and statement continue unbroken. Total-ownership sanity (≠100%) is an advisory report, not a constraint.

**clients**: `name`, `company_name`, `email`, `phone`, `website`, `billing_address_*`, `tax_identifier`, `payment_terms_days`, `currency`, `province_for_tax char(2)` (place of supply input; nullable, required before invoicing), `is_non_resident bool`, `notes`, `status`. **client_contacts**: composite FK to clients; partial unique index for one primary per client.

**contracts**: `client_id`, `contract_number`, `title`, `description`, `contract_type`, `billing_model`, `start_date`, `end_date`, `hourly_rate`, `daily_rate`, `fixed_amount`, **`monthly_retainer`**, **`expected_hours`**, `currency`, `billing_frequency`, `payment_terms_days`, `recurring_cadence` + `recurring_next_date` (real columns; `recurring_settings jsonb` only for rarely used extras), `renewal_reminder_days`, `status`. CHECKs: the rate column implied by `billing_model` is not null.

**time_entries**: `contract_id`, `entry_date`, `quantity numeric(9,2)`, `unit (hours,days)`, `description`, `is_billable`, `status (unbilled,invoiced,non_billable)`, no `invoice_line_id` column. The link is the table `invoice_line_time_entries (corporation_id, time_entry_id UNIQUE, invoice_line_id)`: `time_entry_id UNIQUE` means an entry can sit on at most one invoice line (database-enforced; composite FKs to both parents). Entries linked to an issued invoice are locked by trigger; voiding the invoice deletes the link rows inside the void workflow (audited) and returns the entries to `unbilled`.

**number_sequences**: `sequence_type (invoice,credit_note,contract)`, `prefix`, `next_value bigint`, `padding smallint`, `include_year bool`, `format`. `UNIQUE (corporation_id, sequence_type)`. Allocation happens inside `issue_*` workflow functions via `UPDATE … SET next_value = next_value + 1 RETURNING` (row lock serialises concurrent issues; same transaction as the status change, so a rollback releases the number: no gaps from aborted issues). Issued document numbers: `UNIQUE (corporation_id, invoice_number)` where not null.

**invoices**: `client_id`, `contract_id null`, `invoice_number null` (null while draft), `status (draft,issued,void)` (Fable L1: `issued` = numbered and posted; "sent" is the separate `sent_at` timestamp) — **`partially_paid`/`paid`/`overdue` are derived** (view `invoice_status_view`) from allocations, credit notes and `due_date` vs corporation-timezone today. `client_request_id` per §1. `issue_date`, `due_date`, `service_period_start/end`, `currency`, `exchange_rate`, `fx_rate_source`, `fx_rate_date`, `subtotal`, `tax_total`, `total` (document totals; written once at issue by the workflow function from lines; **draft totals are always recomputed**), `place_of_supply_province`, `tax_rule_version_id` (FK to `ref.tax_rule_versions`; Fable L2), `notes`, `sent_at`, `issued_at`, `voided_at`, `void_reason`, `recurring_source_contract_id`, `recurring_period_key` (unique with contract to prevent duplicate draft generation). Issued rows are immutable except `sent_at`, `status→void` via function (trigger).
**invoice_lines**: `invoice_id`, `line_no`, `description`, `quantity`, `unit_price`, `line_total` (generated column = round(quantity*unit_price,2) — rounding mode named in domain, mirrored in a pgTAP test), `tax_code`, `tax_rate`, `tax_amount`, `revenue_account_id`.
**credit_notes / credit_note_lines**: mirror invoices; `original_invoice_id`, own sequence, `reason`, `status (draft,issued,void)`, `refund_bank_account_id null`.
**credit_note_applications**: `credit_note_id`, `invoice_id`, `amount` (reduces invoice balance).
**payments**: `received_date`, `bank_account_id`, `amount`, `currency`, `exchange_rate`, `payment_method`, `reference`, `client_id`, `status (recorded,void)`. **payment_allocations**: `payment_id`, `invoice_id`, `amount`; `CHECK(amount>0)`. Unapplied remainder = payment.amount − Σ allocations (view), posted to *Unapplied receipts*. Invoice `amount_paid` = Σ allocations + Σ credit applications (view, not column). Over-allocation prevented by a constraint trigger (Σ allocations ≤ invoice total − credits, evaluated with `FOR UPDATE` on the invoice row).

**suppliers**: `name`, `default_category_id`, `default_tax_code`, `tax_number`, `status`; `UNIQUE (corporation_id, lower(name))`.
**expense_categories**: spec fields + `account_id` (default expense ledger account), `is_system`. 
**expenses**: `supplier_id`, `supplier_reference`, `expense_date`, `description`, `category_id`, `amount_before_tax`, `tax_amount`, `total_amount` (CHECK total = before + tax), `currency`, `exchange_rate`, `tax_code`, `itc_eligible_percentage`, `business_use_percentage`, `deductible_percentage` (reporting attribute only; does **not** alter postings), `expense_classification (operating,capital,personal,prepaid)`, `personal_share_treatment (charge_shareholder,corporation_bears_review)` (ACCOUNTING-MODEL §3.2; default `corporation_bears_review` for corporation-owned/leased vehicles), `paid_by_type (bank_account,credit_card,shareholder,employee)`, `paid_from_bank_account_id`, `paid_by_shareholder_id`, `paid_by_employee_id`, `payment_date`, `client_id`, `contract_id`, `vehicle_id`, `service_period_start/end` (prepaid flag), `review_status (none,review_required,reviewed)`, `receipt_status` (derived view, not a column), `status (draft,posted,void)`. CHECK: exactly one `paid_by_*` target matches `paid_by_type`.
**expense_receipts**: `expense_id`, `document_id` (link table; composite FKs).
**capital_assets**: `description`, `acquisition_date`, `cost`, `tax_paid`, `supplier_id`, `suggested_cca_class`, `disposal_date`, `disposal_proceeds`, `source_expense_id UNIQUE`.

**bank_accounts**: `name`, `account_type`, `institution`, `last_four char(4)`, `currency`, `ledger_account_id`, `status`, `opening_balance_entry_id`. **bank_transactions** (populated later): `bank_account_id`, `posted_date`, `description`, `amount`, `import_batch_id`, `external_id`, `status (unmatched,matched,ignored)`, and match links through **`bank_transaction_matches (bank_transaction_id, payment_id null, expense_id null, transfer_id null, CHECK exactly one)`** (explicit FKs, no polymorphism). **bank_reconciliations**: `bank_account_id`, `statement_end_date`, `statement_closing_balance`, `status`, with `bank_reconciliation_items`. **account_transfers**: `from_bank_account_id`, `to_bank_account_id`, `amount`, `transfer_date` (credit-card payments are transfers).

**vehicles / mileage_logs**: spec fields; `vehicles.total_annual_km`/`business_annual_km` are **dropped** (computed from `mileage_logs` per year; the odometer-reading table `vehicle_odometer_readings` supplies annual totals). `mileage_logs`: `source (manual,gps)`, `start_lat/lng`, `end_lat/lng` (nullable, deleted after trip finalisation per policy), `has_business_purpose` (GPS trips do not count until true), `distance_km`, `business_distance_km`, `idempotency_key`. **mileage_allowance_postings** records the rate rule version and amount.

**employees / payroll_profiles / payroll_runs / payroll_run_items**: spec fields. `payroll_runs` totals are **computed** by view from items; snapshot stored on `approved`. `payroll_run_items` add `eligibility_ei_review_status`, `other_deductions`, `calculation_version null` (null = user-entered), `calculation_source (manual,validated_calc)`. `payroll_remittances`: `period`, `due_date` (from remitter rule), `amount_owed` (view), `paid_amount`, `paid_date`, `bank_account_id`. No SIN column exists anywhere.

**shareholders / dividends**: `dividends`: `shareholder_id`, `declaration_date`, `payment_date`, `dividend_type (eligible,non_eligible)`, `gross_amount`, `settlement_method (bank,shareholder_loan)`, `bank_account_id`, `tax_year` (**derived** from payment/credit date by generated column or view, never input), `payment_reference`, `resolution_document_id`, `t5_status`. Not an expense; the table has **no FK to any expense/payroll table** (pgTAP asserts this).

**gst_hst_periods**: `period_start`, `period_end`, `filing_due_date`, `status (open,prepared,filed)`, `filed_date`, `paid_status`, `rule_version_id`, **snapshot columns written only on `filed`**: `snapshot_line_101…` as a single `worksheet_snapshot jsonb` + `snapshot_net_tax numeric`. Live period figures are views over the ledger.
**gst_hst_instalments**: reminders and recorded payments.

**other_income**: `received_date`, `bank_account_id`, `amount`, `description`, `income_account_id`, `tax_code`. Replaces the `income_entries` design: invoice revenue comes only from the ledger; this table exists only for income with no invoice.

**documents**: `document_type`, `file_name`, `storage_path` (**generated by the database**, never client-supplied: a `BEFORE INSERT` trigger sets `<workspace_id>/<corporation_id>/<id>/<random>`; immutable by trigger; `CHECK` that the prefix equals the row's own ids; `UNIQUE`; Fable M3), `content_type`, `file_size`, `sha256`, `scan_status`, `uploaded_by`, `uploaded_at`, `version_of null`, `metadata jsonb`. **Link tables** (explicit FKs, composite): `client_documents`, `contract_documents`, `invoice_documents`, `expense_receipts`, `payroll_run_documents`, `dividend_documents` (resolution), `capital_asset_documents`. Orphan documents allowed (uploaded then attached). A trigger on `storage.objects` is **not** relied on; the `documents` row is the authority and storage RLS joins to it (see RLS-POLICIES.md).

**tasks, notifications, tags, saved_reports**: as spec; `tasks.assigned_user_id` must be a member of that corporation (constraint trigger).

**import_batches / import_batch_rows**: batch status, row-level results; posting by the same workflow functions; `reversed_at` reverses by voiding created docs (never hard delete).

**device_tokens**: `user_id`, `platform`, `token_hash`, `last_seen_at` (not corporation-scoped; own-row RLS).

**api_idempotency**: `user_id`, `corporation_id`, `route`, `key`, `request_hash`, `response_status`, `response_body`, `created_at`; `UNIQUE (user_id, corporation_id, route, key)` (Fable H8); retained 30 days. Offline-queue durability beyond that comes from `client_request_id` unique columns (§1), not from this table.

**Added after Review 4 (Fable R4 C1/M1/M3).** `journal_lines.gst_hst_period_id` (FK; reporting period of a tax-coded line; default = period containing the date, else the next open period with a review flag); `ledger.period_lock_events (append-only; trial-balance snapshot at lock)`; guard triggers on dated source tables take `FOR SHARE` on the period row, the same lock `post_entry` takes, so an edit cannot race a relock.

**Added after Review 2 (Fable H1/H2/H3/H6/M12).**
- **Repeatable-event source tables (each row is a posting source; key = its id):** `expense_payments` (partial/multiple payments of one expense), `gst_hst_filings` (one row per filing attempt; unlock + re-file creates a new row), `opening_balance_sets` (versioned), `fiscal_year_closings` (one per close/re-close), plus the existing `payment_allocations`, `credit_note_applications`, `payroll_remittances`, `loan_payments`, `corp_tax_instalment_payments`. `journal_entries` is keyed `UNIQUE (corporation_id, source_type, source_id, source_event)` against these rows.
- **Workflow-only vs draftable:** every financial table is tagged in `ref.table_classes` (`draftable` | `workflow_only`); a catalog test fails if a new financial table is untagged; workflow-only tables have no INSERT/UPDATE/DELETE grant for `authenticated`.
- `ledger.accounts`: `allow_manual_posting bool`; `journal_lines`: CHECK trigger requires `shareholder_id` on shareholder-loan accounts. `journal_entries`: `rule_code text`, `rule_version int`.
- **GST/HST registration by date (H6):** `corporation_gst_registrations` is consulted by posting builders at document date. Revenue/expense lines carry `tax_code` that includes jurisdiction and rate; `ledger.quick_method_ytd` view gives fiscal-year-to-date eligible revenue and credit used (for the 1% first-$30,000 credit), derived from ledger lines, never stored.
- Loans/tax instalments: `loans (id, corporation_id, lender_name, opening_date, original_principal, ledger_account_id, status)` (the loan itself; `ledger_account_id` is its liability account) and `loan_payments (loan_id, payment_date, principal, interest, bank_account_id)` and `corp_tax_instalment_payments` are workflow-only record tables (screens in the first release per D-34; the CPA-facing calculation of required instalments is **not** built). `corp_tax_instalment_payments (payment_date, amount, tax_type, period_label, bank_account_id, reference)`.

**Added after Review 1 (Fable M6/M7/M9):** `ops.exports (id, workspace_id, corporation_id, requested_by, kind, params, status, storage_path, expires_at)` for async exports; `public.feature_flags` (global + per-workspace override, platform-written); `public.email_consents (user_id/email, purpose, granted_at, withdrawn_at, source)` for CASL; `public.privacy_requests (workspace_id, requester, type [access,correction,export,deletion], status, due_at)`; `ops.rate_limits (key, window_start, count)`; `ops.job_queue (id, job_name, corporation_id, payload, run_after, attempts, status)` — the scheduler enqueues **one item per corporation** and workers process bounded batches (a single `pg_net` call cannot fan out to thousands of tenants); `audit.audit_logs` is monthly-partitioned with a **default partition** plus a creation job, so a missing month never blocks a financial write.

**plans / subscriptions / entitlements**: `plans(entitlements jsonb)` global; `subscriptions` per workspace; webhook event table `billing_events (provider_event_id UNIQUE)`.

**[Phase 3, as built: migrations `20261116100000`, `…100100`, `…100200`; where §3 and §5 differ, this note and DECISIONS D-74 to D-83 win.]** Built: `corporations` gains address, industry, website, `reporting_preference` (display only), `invoices_other_currencies` and `onboarding_steps`; dated history tables `corporation_gst_registrations`, `corporation_gst_methods`, `corporation_payroll_settings`; `bank_accounts` (name, type, institution, last four) and `shareholders`/`shareholdings` **without** `ledger_account_id` or `employee_id` (Phase 4 and 5); `clients`, `client_contacts`, `suppliers` (no default category or tax code yet), `contracts` (adds the `billing_model` vocabulary, `recurring_interval_days` and status `archived`), `time_entries` (no invoice link yet; `status` derived), `documents` (spec types, `tags`, `description`), link tables `client_documents` and `contract_documents`, `opening_balance_sets` and `opening_balance_lines` (a draft, nothing posted). `journal_lines.shareholder_id` now has its composite foreign key. No `number_sequences`, `fiscal_year_basis`, `tax_information` or `province_for_tax`-based rules yet. All tables carry the tenant columns, composite foreign keys, RLS, the actor stamp and the audit trigger; plain records are written through the Data API with column grants, history and edits through RPCs (RLS-POLICIES §9).

## 6. Ledger tables (schema `ledger`; no direct DML for any API role)

**[Phase 2b, as built: migrations `20261114100900`, `20261115100000`, `20261115100100`; where the text below differs, this note and ACCOUNTING-MODEL §5.1 win.]** Tables: `accounts` (adds `is_contra`, generated `normal_side`; GIFI empty), `fiscal_years` (1 to 371 days), `fiscal_periods`, `period_lock_events` (`occurred_at` is `clock_timestamp()`), `fiscal_year_closings` (one row per close or reopen: the posting source), `journal_entries` (**no `status` column**: every row is posted; adds `txid xid8`; `workspace_id` on every ledger table), `journal_lines` (dimension columns `shareholder_id`, `tax_code`, `gst_hst_period_id` without foreign keys until their tables exist), `posting_sources` (the verifier registry). Only the `trial_balance` view exists. Tagged `workflow_only` (registry: `global_reference`). Limits: `docs/database/LEDGER-LIMITATIONS.md`.


**accounts**: `code`, `name`, `account_type (asset,liability,equity,revenue,expense)`, `normal_side`, `parent_id`, `gifi_code`, `gifi_code_when_credit null`, `gifi_code_when_debit null` (for the shareholder-loan account, which maps to a different GIFI code by balance sign), `is_system`, `system_key null` (stable key such as `ar`, `gst_collected`, `shareholder_loan`; postings reference accounts by `system_key`, not by code), `is_active`. `UNIQUE (corporation_id, code)`, `UNIQUE (corporation_id, system_key) WHERE system_key IS NOT NULL`. System accounts: delete blocked by trigger.
**fiscal_years** (Fable H6): `start_date`, `end_date`, `status (open,closed)`, `closing_entry_id null`, `closed_by`, `closed_at`; EXCLUDE overlapping ranges per corporation; supports a short first year and a changed year-end (a year-end change inserts the next year with the new end date). `corporations.fiscal_year_end_month/day` is only the *default for generating the next year*. **fiscal_periods**: `fiscal_year_id` (composite FK), `period_start`, `period_end`, `status (open,locked)`, `locked_by`, `locked_at`, `lock_reason`, `lock_source (gst_hst_filed,manual,year_close)`. EXCLUDE overlapping ranges; periods are months (no adjustment period; owner decision OQ-6, ACCOUNTING-MODEL §4). Months are generated with the year (by a job and at corporation creation); `post_entry` refuses a date with no period instead of creating one silently.
**journal_entries**: `PRIMARY KEY (corporation_id, id)`; `entry_date`, `description`, `source_type`, `source_id`, `source_event` (e.g. `issue`, `void`, `receive`), `idempotency_key text not null`, `payload_hash bytea` (computed by `post_entry`), no `status` column (every row is posted; drafts live in source documents), `txid xid8` (the posting transaction), `reverses_entry_id null`, `fiscal_period_id`, `posted_by`, `posted_at`, `kind (standard,reversal,adjustment,closing,opening)`. `UNIQUE (corporation_id, idempotency_key)`, `UNIQUE (corporation_id, source_type, source_id, source_event)`. Reversal: `UNIQUE (corporation_id, reverses_entry_id)` (one reversal per entry; partition-ready).
**journal_lines**: `journal_entry_id`, `line_no`, `account_id`, `debit numeric(19,2) ≥ 0`, `credit numeric(19,2) ≥ 0`, `CHECK ((debit=0) <> (credit=0))`, `currency`, `foreign_amount`, `exchange_rate`, `client_id`, `contract_id`, `supplier_id`, `shareholder_id`, `tax_code`, `memo`. **Ledger amounts are rounded to cents; they are `numeric(19,2)`**. Index `(corporation_id, account_id, entry_date)` (entry_date denormalised onto lines, enforced equal by trigger) for trial balance/GL; `(corporation_id, shareholder_id)`.
**Enforcement** (full detail in ACCOUNTING-MODEL.md §5): `REVOKE INSERT/UPDATE/DELETE` on both tables from `anon, authenticated, service_role`; only `ledger.post_entry` (owner-run) writes; BEFORE UPDATE/DELETE/TRUNCATE triggers raise; a **deferred constraint trigger on `journal_entries`** (once per entry at COMMIT) asserts `Σdebit = Σcredit` over its lines and `count(lines) ≥ 2`; BEFORE INSERT trigger asserts account/entry/period share `corporation_id`, account active, period open (re-check under `FOR SHARE` lock on the period row).
Views (security_invoker): **built in Phase 2b: `ledger.trial_balance` only.** Planned with the reports (Phase 6): `ledger.account_balances`, `ledger.general_ledger`, `ledger.shareholder_loan_statement`, `ledger.ar_aging`, `ledger.gst_hst_position`, `ledger.profit_and_loss`, `ledger.balance_sheet`. Ledger views are the **only** source for reports and dashboard.

## 7. Operations, audit, platform

- `audit.audit_logs` — `id bigint identity`, `workspace_id`, `corporation_id null`, `actor_user_id`, `actor_kind (user,system,staff)`, `action`, `entity_type`, `entity_id`, `before jsonb`, `after jsonb`, `metadata jsonb`, `created_at`, `request_id`. **Partitioned by month**. `REVOKE UPDATE, DELETE, TRUNCATE`; blocking triggers; written by `audit.log()` (`SECURITY DEFINER`) and row triggers on financial tables. Tenant read (Fable H5): rows with a `corporation_id` are readable only by members holding `audit.read` **for that corporation** (corporation helper); rows with null `corporation_id` (workspace-level events: invites, role changes) only by `scope='all'` Owner/Admin via `private.workspaces_with('audit.read')`. The same two-rule split applies to `notifications`, `import_batches`, `invitations`, `exports` and `workspace_people` (a view that exposes only names of co-members the caller shares a corporation or workspace-level role with). A corporation-scoped Admin/Accountant never sees another corporation's before/after values. No secrets/tokens in `before/after` (column allow-list per table).
- `ops.job_runs`: `job_name`, `corporation_id null`, `idempotency_key`, `started_at`, `finished_at`, `status`, `details`; `UNIQUE (job_name, idempotency_key)`; staff-only read.
- `platform.platform_staff (user_id PK, role, mfa_required true, active)`; `platform.support_access_grants (id, staff_user_id, workspace_id, scope (read_metadata,read_financial), reason, granted_by_owner_user_id null, starts_at, expires_at ≤ 8h, revoked_at)`; grant creation requires an **owner-approved** workflow (owner sees and can revoke it). Staff have **no tenant RLS policies**; support reads use `support.*` audited RPCs that verify a live grant and write `audit_logs` (`actor_kind='staff'`) visible to the owner.

## 8. Index plan (RLS and reports)

- Access: `corporation_members (user_id, corporation_id)` (the RLS probe), `(corporation_id, user_id)`; `workspace_members (user_id, workspace_id)`.
- Every tenant table: PK, `UNIQUE (corporation_id, id)` (doubles as the composite-FK target and the leading-`corporation_id` index), and `(corporation_id, <date>)` for date-range reports (`invoices(corporation_id, issue_date)`, `expenses(corporation_id, expense_date)`, `time_entries(corporation_id, entry_date)`).
- Ledger: `journal_lines (corporation_id, account_id, entry_date) INCLUDE (debit, credit)`; `journal_entries (corporation_id, entry_date)`, `(corporation_id, source_type, source_id)`.
- Partial indexes for open work (`invoices WHERE status='issued'`, `time_entries WHERE status='unbilled'`).
- Scale note: ~thousands of tenants × tens of thousands of lines each = 10⁸-row order for `journal_lines` at the upper end. **Decision (Fable M1 accepted): do not partition in the first migration.** Posted rows are immutable, so a later copy-and-swap into a hash-partitioned table (by `corporation_id`) is cheap. Keys are partition-ready now (ledger PKs and uniques lead with/include `corporation_id`). PostgreSQL docs (source-checked 2026-11-13): unique/PK constraints on a partitioned table must include all partition-key columns — satisfied. Whether DEFERRABLE constraint triggers and foreign keys referencing partitioned tables behave as needed is **UNVERIFIED in the docs**; it becomes a named Phase 2/4 spike (local PG test) that must pass before any partitioning, and is also why the balance assertion lives inside `post_entry` as the primary check.
- Reporting indexes assume `(corporation_id, account_id, entry_date)` covering; trial balance for a year of a typical contractor (~10⁴ lines) is trivially cheap; partitioning is for the tail, not the median tenant.

## 9. Part 18 "Added in v2" issues — resolution

| Issue | Resolution |
|---|---|
| Every tenant table has `workspace_id` + `corporation_id` + composite FKs | Convention §1; `(workspace_id,corporation_id)` FK to corporations; child FKs on `(corporation_id,id)`. |
| `created_at/updated_at/created_by/updated_by` | Convention §1; trigger-maintained. |
| `clients.name`, `tax_identifier`; `contracts.monthly_retainer`, `expected_hours` | Added §5. |
| `expenses.supplier` → `supplier_id`; `paid_by_*`, `review_status`, `updated_by` | §5 expenses. |
| `payments` gains `bank_account_id`; multi-invoice allocation | `payments` + `payment_allocations`. |
| `dividend_distributions.shareholder_name` → `shareholder_id`; `settlement_method` | `dividends` table. Renamed to avoid the "distribution" ambiguity. |
| Stored derived totals | Not stored: invoice amount paid/balance/status, payroll run totals, vehicle annual km, GST period live figures (views). Snapshotted only at lock/approval (`gst_hst_periods.worksheet_snapshot`, approved payroll totals). Document totals on invoices are written once at issue and checked by control-total test. |
| `income_entries` reconsidered | Removed; `other_income` only; revenue reports read ledger only. |
| Polymorphic references | Link tables with composite FKs (§5 documents); `bank_transaction_matches` explicit FKs; `journal_entries.source_type/source_id` is polymorphic **by design** and is protected by a per-source-type constraint trigger in `post_entry` (source row must exist in the same corporation) plus a pgTAP test enumerating every source type. |
| `audit_logs` append-only, before/after | §7. |
| Invitations out of `workspace_members`, hashed single-use expiring token | §3. |
| Tax rule tables global, write-restricted | §4 `ref` schema. |
| Soft delete / retention | §1 status model; retention: statutory records kept ≥ 6 years from end of the last related tax year (CRA page checked 2026-11-13); account closure ≠ data destruction; deletion workflow exports first; documented in OPEN-QUESTIONS OQ-7 (legal review). |
| JSONB discipline | §1. |

## 10. Migration strategy (Step 3C)

- **Tooling:** Supabase CLI migrations in `supabase/migrations/` (timestamped, forward-only SQL), applied locally with `supabase db reset`/`start`, tested by `supabase test db` (pgTAP). The CLI is not installed yet; installation is a Phase 1 item for owner approval (OQ-15). CLI behaviour is checked with `--help` before relying on any flag (docs for `supabase test db` and the pgTAP guide differ in places).
- **File discipline:** one concern per migration; a table, its RLS enablement, policies, indexes, triggers and grants live in the **same** migration (a catalog pgTAP test fails the build for any table without RLS, any function without an explicit grant allowlist entry, any financial table missing a `ref.table_classes` tag).
- **Order:** (1) extensions and schemas, `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE`, roles; (2) `ref` tables + seed rule data (with `verification_status`); (3) identity/workspace/membership + `private` helpers + sync triggers; (4) audit; (5) tenant business tables by module in dependency order with composite keys; (6) ledger tables, `post_entry`, guard triggers; (7) `workflow.*` functions; (8) report views (`security_invoker`); (9) storage bucket + policies; (10) jobs/queue; (11) generated types committed and checked in CI.
- **Evolution:** expand → backfill (batched, idempotent) → contract. No column drops/renames in one step. Never edit an applied migration; fix forward. Rollback for a bad deploy = forward fix; disaster = PITR restore (Pro add-on) after the Phase 10 restore test.
- **Environments:** local → staging → production, migrations applied to staging first (spec 36.5). Applying anything **destructive** to a non-local database is stop gate 5; production migrations also require CI green.
- **Seed data:** `supabase/seed.sql` is development-only; it refuses to run unless a `NL_ENV=development` setting is present, and CI checks that production migrations contain no demo data (CLAUDE.md §10.8). Reference/rule data ships through migrations, not seeds.
- **Types:** generated TypeScript types from the schema are committed; CI fails on drift. The MCP Supabase tools are used for documentation search only in this project; no remote database is touched in Phase 0.
- **Ledger and rule changes:** a new posting-rule version never rewrites old entries (`rule_code`/`rule_version` stored on entries); corrections are reversal + repost.


**[Phase 4, as built: migrations `20261117100000` to `…100600`; where §3 and §5 differ, this note and DECISIONS D-84 to D-98 win.]** New: `number_sequences`, `ref.gst_hst_rates`, `ref.expense_tax_rules`, `ref.vehicle_rate_rules`, `ref.gifi_codes`, `expense_categories`, `invoices`, `invoice_lines`, `invoice_time_entries`, `credit_notes`, `credit_note_lines`, `payments`, `payment_allocations`, `credit_note_applications`, `expenses`, `expense_payments`, `capital_assets`, `expense_documents`, `other_income`, `bank_transfers`, `shareholder_loan_transactions`; views `invoice_balances`, `payment_unapplied`, `credit_note_unapplied`, `expense_balances`, `invoice_overview`, `expense_overview`, `chart_of_accounts`, `record_balances`, `shareholder_loan_statement`, `tax_rate_lookup`. Changed: `bank_accounts` and `shareholders` gain `ledger_account_id`; `suppliers` gain `default_category_id` and `default_tax_code`. Documents are CAD only. **Not built (Phase 4 scope cut):** vehicles, mileage, `loans`, `loan_payments`, instalments, `bank_transactions`, `recurring` generation, write-offs, `opening` invoices.
