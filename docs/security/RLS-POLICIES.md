# NorthLedger — RLS Policies and Permission Matrix

**Status: matches the migrations of Phase 2a** (`supabase/migrations/20261114100000` to `…100700`), checked against the live local database by `supabase/tests/database/010-catalog.test.sql`. Phase 0's draft of this file is in git history; where it differed, see `docs/architecture/DECISIONS.md` D-50 to D-59. The ledger tables of Phase 2b are in §2 and §8; the Phase 3 business tables are in §9; financial workflow tables (Phase 4 onward) are not here yet.

## 1. Strategy as deployed

1. **One access table.** `public.corporation_members(user_id, corporation_id, role)` is the effective-access table. It is written only by the definer functions of §3 (and the `corporations` insert trigger for all-scope members), never by an API role. Workspace-level rights come from `public.workspace_members` (active rows, all-corporation scope only).
2. **Capabilities, not role names.** `ref.role_capabilities(role, capability, is_write, workspace_level)` is seeded from `packages/domain/src/permissions/matrix.ts` by migration 2 (`node scripts/gen-capability-seed.mjs`). `tests/integration/src/permission-matrix.test.ts` fails the build if the table and the TypeScript matrix differ.
3. **Helpers return `uuid[]`, evaluated once per statement.** Policies use `col = any (((select private.corporations_with('cap')))::uuid[])`. The Phase 0 spelling without the cast does not parse (D-51). `EXPLAIN` shows one InitPlan per helper and an index condition on the leading column.
4. **Write capabilities are switched off by the database for read-only states.** A capability with `is_write` returns nothing when the workspace is `suspended` or `closed` or its entitlement is `lapsed` (`private.workspace_entitled`). Access-reducing capabilities (`member.remove*`, `security.revoke`, `billing.manage`, `workspace.close`) are not write-gated: removing a member always works.
5. **`private.current_user_id()`** reads the verified claims (`request.jwt.claim.sub` / `request.jwt.claims`), like `auth.uid()`, and is used everywhere because the function-owner role has no USAGE on schema `auth`. A pgTAP test asserts they agree; PostgREST, Storage and Realtime all populate it (D-53 to D-55).
6. **Definer functions run without row-level help.** `postgres` has BYPASSRLS, so **every definer function is owned by `nl_definer`** (NOLOGIN, no BYPASSRLS, no CREATE on any schema), which has least-privilege table grants and one `USING (true)` policy per table it touches. That policy gives no isolation by itself: each function authorizes explicitly in its body, pins `search_path = ''` and schema-qualifies names. The two exceptions, `private.verified_email_of` and `private.mfa_factor_state` (owned by `postgres`, single-purpose readers of `auth.*`), are on the catalog allowlist. `nl_workflow` is reserved for workflow functions and guard triggers (D-52).
7. **Default privileges are revoked** (migration 1) and every grant is explicit per object (D-57).

## 2. Table classes and policies (deployed)

`ref.table_classes` tags every table; a catalog test fails on an untagged one.

| Table | Class | `authenticated` privilege | Policy (SELECT unless stated) |
|---|---|---|---|
| `public.profiles` | personal | SELECT; UPDATE (`full_name`, `timezone`, `locale`) | `id = any(visible_user_ids())` (self, plus members visible to a `member.read` holder); UPDATE own row only |
| `public.workspaces` | access | SELECT | `id = any(my_workspaces())` |
| `public.workspace_members` | access | SELECT | own row, or `workspace_id = any(workspaces_with('member.read'))` |
| `public.corporations` | access | SELECT | `id = any(corporations_with('corporation.read'))` |
| `public.corporation_members` | access | SELECT | own row, or `workspaces_with('member.read')` |
| `public.invitations` | access | SELECT of every column **except `token_hash`** | `workspaces_with('member.read')` (all-scope Owner/Admin) |
| `public.invitation_corporations` | access | SELECT | `workspaces_with('member.read')` |
| `public.workspace_entitlements` | access | SELECT | `workspace_id = any(my_workspaces())` |
| `public.notifications` | personal | SELECT; UPDATE (`read_at`) | own rows **and** (`corporation_id` is null or the user still has `corporation.read` there) |
| `public.documents` | tenant_business | SELECT | `document.read_sensitive`, or (`not is_sensitive` and `document.read`) |
| `audit.audit_logs` (+ view `public.audit_log_view`, `security_invoker`) | audit | SELECT on the parent only; partitions have RLS on and no grant | rows with a corporation: `corporations_with('audit.read')`; rows without one: `workspaces_with('audit.read_workspace')`; own sign-in events (no workspace, `entity_type='session'`) |
| `ledger.accounts`, `fiscal_years`, `fiscal_periods` | workflow_only | SELECT | `corporation_id = any(corporations_with('report.read_limited'))` (every role incl. Viewer) |
| `ledger.journal_entries`, `journal_lines`, `period_lock_events`, `fiscal_year_closings` | workflow_only | SELECT | `corporations_with('report.read')` (no Viewer); no INSERT/UPDATE/DELETE/TRUNCATE for any API role; `nl_workflow` is the only writer and the posted rows are immutable even to it |
| `ledger.posting_sources` | global_reference | none | no policy for API roles (the registry is invisible) |
| view `ledger.trial_balance` | — | SELECT | `security_invoker`: the caller's RLS on the lines applies |
| `ref.*`, `platform.*`, `ops.*` | global_reference / platform / ops | none | no policy for API roles (they read nothing) |
| `storage.objects` | — | SELECT | `bucket_id='documents'` and a `documents` row with that path is `available` **and visible to the caller** |

Nobody has INSERT, UPDATE or DELETE on any of these through the Data API, except the two own-row column updates above. `anon` and `service_role` hold no table privilege anywhere in our schemas.

Triggers that keep the model true: `workspace_id` is overwritten from the corporation on insert; `workspace_id`, `corporation_id` and `id` cannot change; `storage_path` is generated and immutable; one active owner per workspace (partial unique index plus a deferred constraint trigger); a removed member can own no `corporation_members` row; a `corporation_members` row requires an active member and its `(workspace_member_id, workspace_id, user_id, role)` must match the member row (composite FK, `ON UPDATE CASCADE`); audit rows cannot be updated, deleted or truncated (parent and every partition).

## 3. Functions (deployed)

Callable by `authenticated` (all `SECURITY DEFINER`, owner `nl_definer`, no actor parameter; the actor is the verified subject). Errors: 28000 not signed in, 42501 not allowed, P0002 not found (also for ids the caller cannot see), 22023 invalid, 23505 conflict, 54000 limit, NL001 MFA required, NL002 invalid invitation.

| Function | Who | Effect |
|---|---|---|
| `create_workspace(name)` | any signed-in user (max 10 owned) | workspace, owner membership, free entitlement, audit |
| `update_workspace(id, name, settings)` | rename: Owner; display settings: Owner, Admin | audit |
| `close_workspace(id)` | Owner, needs `aal2` and an authenticator verified over 24 h ago (D-62) | status `closed` (read-only); never deletes records |
| `create_corporation(...)` | Owner, Admin (all-scope) | inserts; the trigger grants every all-scope member |
| `update_corporation_settings(id, patch)` | legal keys: `corporation.legal_settings`; `operating_name`/`settings`: `corporation.operational_settings`; unknown keys refused | audit with before/after |
| `invite_member(ws, email, role, scope, corporation_ids)` | Owner: any non-owner role; Admin: Bookkeeper, Viewer; both all-scope | one pending per address (replacing one needs the right to remove that role); 256-bit token returned once, SHA-256 stored, 7-day expiry |
| `accept_invitation(token)` | the invited user, **verified** email must match; inviter must still be an active all-scope member whose role may issue it; workspace active and entitled | single use; reactivates a removed member cleanly; audit; notifies the owner |
| `revoke_invitation(id)` | `member.remove` / `member.remove_limited` (not write-gated) | |
| `change_member_role`, `set_member_scope` | role ceiling as for invitations; never self, never the owner | revokes the member's own pending invitations; role change cascades to `corporation_members` |
| `remove_member`, `leave_workspace` | removal: ceiling, not write-gated; leaving: any non-owner | access rows deleted first, in the same transaction; invitations by or for the member revoked |
| `transfer_ownership(ws, to_user)` | Owner, `aal2` and an authenticator verified over 24 h ago (D-62) | previous owner becomes Admin; one owner at all times |
| `create_document(corp, name, type, size, …)` | `document.write` | DB-generated path; idempotent on `client_request_id` |
| `approve_support_access`, `revoke_support_access` | Owner (`security.manage`; revoke is `security.revoke`) | grants over 8 h refused by CHECK |

Callable by `service_role` only (schema `workflow`, actor as a parameter, re-verified in SQL): `rate_limit_hit(key, limit, window)`, `log_auth_event(actor, event, metadata)` (credentials stripped), `finalize_document(actor, corporation, document, accepted, sha256, size)`.

Policy helpers executable by `authenticated`: `private.corporations_with`, `workspaces_with`, `my_workspaces`, `visible_user_ids`, `current_user_id`, `is_valid_timezone`. The catalog test pins this list exactly, and pins that no function with an actor parameter is executable by `authenticated`.

## 4. Permission matrix

The matrix lives in **one place**: `packages/domain/src/permissions/matrix.ts` (capability → roles, `write`, `workspaceLevel`). API guards, the UI and the database table are generated from or compared against it. Summary (● allowed, ○ read only, — denied; the Phase 0 matrix is unchanged except where D-59 says):

| Capability group | Owner | Admin | Bookkeeper | Accountant | Viewer |
|---|---|---|---|---|---|
| Rename / close workspace, ownership transfer, billing, security | ● | — | — | — | — |
| Workspace display settings, create corporation, read members | ● | ● | — | — | — |
| Invite, change, remove members | any non-owner role | Bookkeeper, Viewer | — | — | — |
| Corporation legal and operational settings | ● | ● | — | — | — |
| Audit log of a corporation | ● | ● | — | ● | — |
| Documents: read (non-sensitive) / read sensitive / write | ●/●/● | ●/●/● | ●/●/● | ●/●/● | ●/—/— |
| Business records (clients … tasks), reports, exports | per `matrix.ts`, seeded now, used from Phase 3 | | | | |

Scoping: an all-scope member holds workspace-level capabilities and has a `corporation_members` row for every corporation; a **selected-scope** member (Admin, Accountant, Bookkeeper, Viewer) has rows only for the chosen corporations, holds **no** workspace-level capability, and every probe for another corporation returns nothing (D-59 (2)).

## 5. Storage

Private bucket `documents` (10 MB, PDF/JPEG/PNG). The only policy is the SELECT policy in §2; there is no client INSERT/UPDATE/DELETE and Supabase blocks direct deletes. Flow: `create_document` (database generates `<workspace>/<corporation>/<document>/<random>.<ext>`) → the server mints a signed upload URL for exactly that path → the browser uploads → the server downloads the object, checks size and **magic bytes** and computes SHA-256 → `workflow.finalize_document` → the document is `available` and readable. A failed check deletes the object and marks the document `rejected`. Retention: objects are never deleted while a record references them.

## 6. The Data API guard pattern (for draftable and workflow-only tables)

`private.guard_financial_transition('number_col', …)` (draftable) and `private.guard_workflow_only()` exist and are tested on throw-away tables (`050-data-api-guard.test.sql`); no financial table exists yet. A draftable table: policies `WITH CHECK` the drafts, plus the guard trigger, which refuses any non-draft insert or update, any value in the listed number columns, and any change to a non-draft row, unless `current_user = 'nl_workflow'`. A workflow-only table: no INSERT/UPDATE/DELETE grant for `authenticated`, plus `guard_workflow_only`. Each Phase 3+ migration adds the one-line trigger and tags the table; the catalog test fails if a `draftable` table lacks the trigger or a `workflow_only` table has a write grant.

## 8. Ledger (Phase 2b)

Single write path: `ledger.post_entry` (owner `nl_workflow`, executable by nobody else) called by `workflow.*` functions (owner `nl_workflow`, `EXECUTE` for `service_role` only, first statement `private.workflow_gate`). Workflow functions in 2b: `lock_period`, `unlock_period`, `relock_period`, `close_fiscal_year`, `reopen_fiscal_year`, `generate_fiscal_year`. The catalog test pins this list. SQLSTATEs added: `NL010` period locked, `NL011` fiscal year closed, `NL012` no fiscal period, `NL013` entry not balanced. Full design: ACCOUNTING-MODEL §5.1; limits: `docs/database/LEDGER-LIMITATIONS.md`.

## 7. Tests (what proves it)

| File | Covers |
|---|---|
| `supabase/tests/database/010-catalog.test.sql` | RLS on and forced everywhere, every table tagged, no anon/service_role table privilege, authenticated SELECT-only plus four own-row columns, `token_hash` unreadable, exact function allowlists, no actor-parameter function for users, definer `search_path` and owner, default-privilege probe per schema, views `security_invoker`, policy-column indexes, Realtime publishes nothing, storage policy and bucket |
| `020-tenant-isolation` | two workspaces: no read of any table or view; no DML; every function path refuses another tenant's ids; composite FKs; mass assignment; ownership invariants; user in two workspaces; anon and secret key; platform staff reads nothing |
| `030-roles`, `035-readonly-invitations-scoped-accountant` | each role's allowed and refused actions; corporation-scoped Admin, Accountant, Bookkeeper; read-only states never block removal; inviter authority; re-invite and revoke ceilings; no membership oracle |
| `040-membership` | workspace and corporation creation, invitation lifecycle (valid, reused, expired, tampered, wrong or unverified email), role and scope changes, removal and re-join, MFA gates, lapsed and closed gates, audit without tokens |
| `050-data-api-guard`, `060-audit-storage-workflow` | the guard pattern, audit append-only and partitions, storage reads, support grants, workflow functions |
| `080-ledger-isolation` | ledger isolation for every role and tenant, no DML for any API role, immutability against the owner, the write-identity guard, the deferred balance trigger, SET ROLE / replication-role / trigger-disable / function probes from API roles |
| `081-ledger-posting`, `082-ledger-year-close`, `083-ledger-calendar` | invariants (balance, idempotency, hash, replay, restricted accounts, shareholder loans, reversal mirror), lock lifecycle with events and snapshots, gating by role, tenant and read-only workspace, the period guard (insert, update, delete), close and reopen, Feb 29 / mid-month / short-first-year calendars |
| `tests/integration/src/ledger-concurrency.test.ts` | 50 parallel posts one key, 35 direct connections one key, payload race, 20 lock races and 10 unlock races (snapshot = settled ledger), parallel numbering, close racing posts, line appended by a later transaction |
| `tests/integration/src/*` | the same over real HTTP sessions: exposed schemas, JWT, claims, secret key, storage flow, Realtime RLS, cross-tenant REST, removed member with a pre-removal token, real TOTP enrolment, matrix drift |
| `apps/web/src/server/api/*` | route manifest, CSRF, error mapping, redirects, CSP, and the API integration suite (tenant resolution, roles, validation, cookie sessions, invitations, rate limit, documents) |

## 9. Business records (Phase 3)

**Write model (DECISIONS D-74).** `authenticated` writes these tables through the Data API with **column-level grants only** and RLS policies whose USING and WITH CHECK use the capability helper (write capabilities are empty for suspended, closed and lapsed workspaces). `workspace_id` is set from the corporation by trigger; `workspace_id`, `corporation_id` and `id` cannot change; `created_by`, `updated_by` and `updated_at` come from the verified subject (`private.stamp_actor`); every change is audited (`private.audit_row`: changed columns only, long text shortened, parent ids in `metadata`). The catalog test pins the exact writable columns (84), the only tables with DELETE (contacts, document links, time entries), and that every writable table has the audit, stamp and workspace triggers and a policy for each privilege.

| Table | Read capability | Write capability | Notes |
|---|---|---|---|
| `clients`, `client_contacts` | `client.read` (all roles) | `client.write` (Owner, Admin, Bookkeeper) | archive needs `record.archive` (`guard_archive`); one main contact kept by trigger; contacts and document links are deletable |
| `contracts` | `contract.read` (all) | `contract.write` (Owner, Admin) | archive needs `record.archive`; rate and model CHECKs |
| `time_entries` | `time.read` (all) | `time.write` (Owner, Admin, Bookkeeper) | `status` not writable (trigger-derived); `invoiced` only for `nl_workflow`, frozen; unit and billability rules in `private.time_entries_rules` (invoker: reads the contract under the caller's RLS; the matrix test pins `time.write ⊆ contract.read`) |
| `suppliers` | `supplier.read` (all) | `supplier.write` (Owner, Admin, Bookkeeper) | archive needs `record.archive` |
| `bank_accounts` | `bank_account.read` (Owner, Admin, Bookkeeper, Accountant) | `bank_account.write` (Owner, Admin, Accountant) | last four digits only (CHECK) |
| `shareholders` | `shareholder.read` (Owner, Admin, Accountant) | `shareholder.write` (same) | holdings: read-only table, `public.set_shareholding` |
| `corporation_gst_registrations`, `…_gst_methods`, `…_payroll_settings`, `shareholdings` | `corporation.read` (all) / `shareholder.read` | RPC only (`corporation.legal_settings`, `shareholder.write`) | dated history, exclusion constraints, no DML grant |
| `client_documents`, `contract_documents` | `client.read` / `contract.read` **and** the document must be visible to the caller | `document.write` | a link row is invisible unless its document is |
| `documents` (extended) | unchanged | `public.update_document` (`document.write`) | status and storage fields cannot be edited |
| `opening_balance_sets`, `opening_balance_lines` | `report.read` (Owner, Admin, Bookkeeper, Accountant) | RPC only (`opening_balance.write`: Owner, Admin, Accountant) | draftable; period guard on `as_of_date`; a posted set is immutable |

New user-callable functions (all `SECURITY DEFINER`, owner `nl_definer`, no actor parameter): `set_onboarding_step`, `set_gst_registration`, `set_gst_method`, `set_payroll_settings`, `set_shareholding`, `update_document`, `save_opening_balances`; `update_corporation_settings` gains the profile keys. No new `workflow.*` function and no new `service_role` privilege.

Tests: `090-business.test.sql` (225 assertions: cross-corporation parents, role matrix, tenants, mass assignment, archive, primary contact, time rules, contract rules, read-only workspaces, history, shareholdings, opening balances, documents, settings, audit), `010-catalog.test.sql` extended (49 assertions), `apps/web/src/server/api/business.integration.test.ts` (every handler against another workspace, every resource's roles and validation).



## 10. Financial workflows (Phase 4)

Migrations `20261117100000` to `…100600` (never edit 1 to 15). **Every table is read through RLS and written only by `workflow.*` functions** (owner `nl_workflow`, `EXECUTE` for `service_role` only, actor re-verified by `private.workflow_gate`):

| Table or view | Read capability | Writes |
|---|---|---|
| `invoices`, `invoice_lines`, `invoice_time_entries`, `credit_notes`, `credit_note_lines`, `payments`, `payment_allocations`, `credit_note_applications`, `other_income`, `number_sequences` (and views `invoice_balances`, `invoice_overview`, `payment_unapplied`, `credit_note_unapplied`) | `invoice.read` | none for `authenticated`; numbering format only through `public.set_numbering_format` (`corporation.operational_settings`) |
| `expenses`, `expense_payments`, `capital_assets`, `expense_documents`, `expense_categories` (and `expense_balances`, `expense_overview`) | `expense.read` | none for `authenticated` |
| `bank_transfers` | `bank_account.read` | none |
| `shareholder_loan_transactions`, view `shareholder_loan_statement` (from the ledger) | `shareholder_loan.read` (statement: also the ledger policy, `report.read`) | none |
| `chart_of_accounts`, `record_balances` (views over `ledger.*`) | the 2b ledger policies | none |
| `ref.gst_hst_rates`, `ref.expense_tax_rules`, `ref.vehicle_rate_rules`, `ref.gifi_codes` (global reference; view `tax_rate_lookup`) | any authenticated | migrations only |

Write capabilities used by the workflows: `invoice.write` (drafts, issue, sent, payments, other income), `invoice.void` (void, credit notes), `expense.write`, `expense.review` (Accountant), `bank_account.write` (transfers), `shareholder_loan.write`, `corporation.operational_settings` (accounts, numbering), `opening_balance.write`, `journal.adjust`. The API handlers check the same capability, then call the workflow with the verified user as the actor.

Guards: draft and posted rows are frozen even for `nl_workflow` except the listed moves; every workflow transaction row is frozen once it has its `entry_id` (`private.freeze_posted_row`); period guards on every dated table; the Data API guard test (`010-catalog`) and the dated-source registry cover the new tables. Tests: `100-invoicing`, `101-expenses`, `102-financial-rls` (as `authenticated` users, including another workspace and a Viewer), plus 20 handler tests with concurrency in `financial.integration.test.ts`.

## 11. Compensation and tax (Phase 5)

Every new table is `workflow_only` (no user session can write; `guard_workflow_only`), has RLS enabled and forced, a read policy through `private.corporations_with(<capability>)` and an `nl_workflow` policy:

| Table | Read capability | Notes |
|---|---|---|
| `employees`, `payroll_profiles`, `payroll_runs`, `payroll_run_items`, `payroll_remittances` | `payroll.read` (Owner, Admin, Bookkeeper, Accountant) | A Viewer sees nothing. No SIN column exists. Items freeze once a run is approved. |
| `dividend_distributions` | `dividend.read` (same roles) | Writes need `dividend.write` (Owner, Admin): an Accountant cannot declare. |
| `gst_hst_periods`, `gst_hst_payments` | `gst.read` (all roles including Viewer) | Filing and payments need `gst.file` (Owner, Admin, Accountant). A filed period never changes (trigger). Only the registration reconciliation (as `nl_workflow`) may delete an empty OPEN period. |
| `ref.gst_hst_rules`, `ref.quick_method_columns`, `ref.quick_method_rates`, `ref.remittance_due_rules`, `ref.payroll_reference_values` | everyone (global reference) | Written by migrations only. Exposed through `*_lookup` views. |

Views (`security_invoker`): `gst_hst_period_overview`, `payroll_run_totals`, `payroll_ytd`, `fiscal_period_list`, `period_lock_history`, the `*_lookup` views. The two ledger-backed views follow the ledger policies (every role that reads limited reports); the history route asks for `report.read`.

Workflow functions (all `service_role` only, owner `nl_workflow`, actor re-verified in SQL): writes use `private.workflow_gate` with a write capability; ledger-built reads (`gst_hst_worksheet_data`, `gst_hst_period_lines`, `gst_hst_threshold_data`, `advisory_facts`, `year_end_checklist`) use `private.read_gate`, which checks the read capability from membership and answers "not found" otherwise (D-111). The routes check the capability first (403), then the database checks again.

Proven by: `110-gst-hst`, `111-payroll-dividends`, `112-year-end` (roles for every function, another workspace, direct DML refused, locked months) and `compensation.integration.test.ts` (every handler against another workspace, role matrix).
