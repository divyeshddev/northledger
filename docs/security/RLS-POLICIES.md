# NorthLedger — RLS Policies and Permission Matrix

**Status: DRAFT v0.2 (Phase 0, reconciled with Fable reviews 1–2; awaiting owner approval).**

Facts used (Supabase docs, fetched 2026-11-13): enable RLS on every table in an exposed schema; name the role with `to`; wrap auth functions in `(select …)` so Postgres evaluates them once per statement (initPlan); index every policy column as the *leading* column of a btree; put `SECURITY DEFINER` helpers in a non-exposed schema with `search_path = ''`; recursive policies raise 42P17 and are broken with a definer function; storage policies live on `storage.objects` (uploads need INSERT; upserts need INSERT+SELECT+UPDATE). "Avoid joins in policies" is **not** stated on the fetched page (UNVERIFIED as official wording) — we avoid them anyway by design.

## 1. Strategy

1. **One access table, one helper.** `public.corporation_members(user_id, corporation_id, role)` is the effective-access table (see SCHEMA §3). It is the only thing RLS consults for tenant tables.
2. **Capabilities, not role names, in policies.** `ref.role_capabilities(role, capability)` is generated from `packages/domain/permissions` (the TS matrix is the single source). A CI test fails if the DB table and the TS matrix differ.
3. **Array-returning helper evaluated once (Fable H4).** Review 1 expected `IN (SELECT setof …)` to be a hashed filter that cannot drive an index or partition pruning (to be confirmed by `EXPLAIN` in the Phase 2 spike — not verifiable without a database in Phase 0). The helper therefore returns `uuid[]` and policies use `corporation_id = any ((select private.corporations_with('cap')))`: the scalar subselect is an initPlan evaluated once per statement, and `= ANY(array)` is index-usable. In addition, **every API query carries an explicit `corporation_id = <resolved>` predicate** (so the planner uses the `(corporation_id, …)` index regardless of policy shape); a CI test fails any repository query on a tenant table lacking it. Write capabilities are also gated on workspace state (Fable C1): suspended/closed workspaces and lapsed subscriptions yield an empty array for `*.write` capabilities, so the database itself is read-only for them.

```sql
create schema if not exists private;

create or replace function private.corporations_with(p_capability text)
returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(cm.corporation_id), '{}')
  from public.corporation_members cm
  join ref.role_capabilities rc
    on rc.role = cm.role
   and rc.capability = p_capability
  join public.workspaces w
    on w.id = cm.workspace_id
  where cm.user_id = (select auth.uid())
    and (not rc.is_write or (w.status = 'active' and private.workspace_entitled(w.id)))
$$;
-- same shape for workspace-level capabilities (members, billing, null-corporation rows):
-- private.workspaces_with(p_capability) returns uuid[]  over public.workspace_members (Fable H5)
-- Shared write-gate predicate, also called by every workflow.* function (one definition, Fable completion check):
-- private.workspace_entitled(p_workspace uuid) returns boolean  (stable, definer, search_path=''):
--   true when the workspace has an active subscription/trial entitlement row OR the instance is in
--   'free mode' (entitlements exist from Phase 2 while everything is free, spec Part 21). Lapsed → false
--   (read-only + export; export workflows do not call it). Suspended workspaces fail via workspaces.status.
revoke all on function private.corporations_with(text) from public, anon, authenticated, service_role;
grant execute on function private.corporations_with(text) to authenticated;  -- policy evaluation only
```

4. **Policy template** (select / insert / update; there is **no DELETE policy** on financial tables, so deletes are denied; non-financial deletable tables get an explicit capability). **Fable C1:** the Data API is open to every member with the publishable key, so policies and triggers must make it impossible to skip the workflow: drafts only, no number, no status change outside `workflow.*`.

```sql
alter table public.invoices enable row level security;
alter table public.invoices force row level security;   -- hygiene only: postgres owns objects on Supabase and has BYPASSRLS

create policy invoices_select on public.invoices
  for select to authenticated
  using (corporation_id = any ((select private.corporations_with('invoice.read'))));

create policy invoices_insert on public.invoices
  for insert to authenticated
  with check (corporation_id = any ((select private.corporations_with('invoice.write')))
              and status = 'draft' and invoice_number is null and issued_at is null);

create policy invoices_update on public.invoices
  for update to authenticated
  using      (corporation_id = any ((select private.corporations_with('invoice.write'))) and status = 'draft')
  with check (corporation_id = any ((select private.corporations_with('invoice.write')))
              and status = 'draft' and invoice_number is null and issued_at is null);

-- Transition guard: a status/number/issued_at change is legal only inside a workflow.* function,
-- which run as a dedicated function-owner role: the guard tests current_user, not a settable flag
-- (Fable R2 H2). Feasibility on Supabase = Phase 2 spike; fallback: a flag set only by a function whose
-- EXECUTE is revoked from authenticated, proven by test.
create trigger invoices_guard before insert or update on public.invoices
  for each row execute function private.guard_financial_transition();
```

   **Draftable tables** (this template applies): `invoices`, `credit_notes`, `expenses`, `payroll_runs`, `dividends`, `gst_hst_periods`. **Workflow-only tables** get **no INSERT/UPDATE/DELETE policy and no grant for `authenticated`** (rows appear only through `workflow.*`): `payments`, `payment_allocations`, `credit_note_applications`, `account_transfers`, `other_income`, `expense_payments`, `payroll_remittances`, `gst_hst_filings`, `gst_hst_instalments`, `bank_reconciliations`, `opening_balance_sets`, `fiscal_year_closings`, `loan_payments`, `mileage_allowance_postings`, `capital_assets` (system-created from expenses). Every financial table is tagged in `ref.table_classes`; a catalog test fails on an untagged one. pgTAP per table: `authenticated` cannot produce a non-draft row, cannot set a number, cannot write a workflow-only table at all, and cannot end with a financial row lacking a journal entry.

   - `workspace_id` is **not trusted from the client**: a `BEFORE INSERT` trigger overwrites it from `corporations`, and the composite FK `(workspace_id, corporation_id) → corporations(workspace_id, id)` rejects any mismatch. Mass assignment of `workspace_id`/`corporation_id` on UPDATE is blocked by a trigger that rejects changes to these columns.
   - Child-parent consistency is the composite FK, **not** the policy (a policy cannot cheaply check parent corporation). Example: inserting an `invoice_lines` row with a `invoice_id` from another corporation fails FK `(corporation_id, invoice_id)`.
5. **Issued/locked immutability** is enforced by triggers (not policies), because a policy that references other tables per row is both slow and bypassable by definer functions.
6. **Ledger and posting**: `ledger` schema is not exposed. Reports are `security_invoker` views in `public` (or `report` schema exposed deliberately) over ledger tables with a SELECT policy on the underlying tables (`ledger.read`). `REVOKE ALL` on ledger tables from `anon, authenticated, service_role` for INSERT/UPDATE/DELETE; `ledger.post_entry` runs as its owner.
7. **Owner bypass is real, so design for it (Fable H3).** Postgres docs: table owners bypass RLS unless `FORCE ROW LEVEL SECURITY`, and roles with `BYPASSRLS` bypass even FORCE. Supabase's RLS guide states `service_role` has `bypassrls` and (paraphrase; verify wording) that definer functions skip RLS when their owner can — on Supabase that is `postgres`. We therefore (a) `ENABLE` (+`FORCE` as hygiene) RLS on all tenant tables, (b) treat every definer function as running **with no RLS**, so each one authorizes explicitly in its own body (actor capability on the corporation, source row belongs to the corporation) and filters by `corporation_id`, (c) keep definer functions few, listed in an allowlist, and reviewed, (d) test: a pgTAP test runs each definer function as a user of another tenant and asserts no cross-tenant read/write. A dedicated non-bypass owner role is a Phase 2 spike.
8. **Role grants**: `anon` has no grants on tenant tables; only auth sign-in endpoints work for anon. `authenticated` gets table privileges, restricted by RLS and by column-level `GRANT UPDATE (col, …)` on sensitive tables (e.g. `corporations`: owner/admin-only columns only through a definer function `update_corporation_settings`).
9. **Realtime** is disabled for ledger, payroll, dividend, shareholder tables (Supabase Realtime Postgres changes respect RLS, but we do not need it for these; reduces surface). UNVERIFIED docs for current Realtime RLS behaviour → Phase 2 test.
10. **Performance checks** (Phase 2 exit): `EXPLAIN` of the five hottest list queries shows a single initPlan/hashed subplan for `private.corporations_with`, and index-only or index scans on `(corporation_id, …)`; pgTAP "policy uses index" smoke tests where feasible; a seeded benchmark at 1,000 corporations × 50k journal lines.

## 2. Access-table maintenance (the part that must never be wrong)

Functions (all `SECURITY DEFINER`, `search_path=''`, callable only via RPC wrappers that authorize the *actor*):

| Function | Actor must be | Effect |
|---|---|---|
| `public.create_workspace(name)` | any authenticated user | creates workspace, owner `workspace_members` row |
| `public.create_corporation(workspace_id, …)` | owner/admin of workspace | inserts corporation; trigger inserts `corporation_members` for every `scope='all'` member; seeds chart of accounts, number sequences, fiscal periods |
| `public.invite_member(workspace_id, email, role, corporation_ids)` | owner/admin (admin cannot invite owner/admin) | inserts `invitations` with `token_hash`; returns raw token **once** to the server for email |
| `public.accept_invitation(token)` | authenticated user whose **verified** auth email = invitation email | constant-time hash compare, marks accepted, creates `workspace_members` + `corporation_members` in one transaction; single-use |
| `public.change_member_role / set_member_scope / remove_member` | owner (admin may manage bookkeeper/viewer only) | updates then **deletes/rewrites `corporation_members` in the same transaction**; audit row |
| `public.transfer_ownership(workspace_id, to_user)` | current owner + recent re-auth (aal2) | swaps roles atomically |

Invariants (pgTAP): every workspace has exactly one owner; no `corporation_members` row exists without a matching active `workspace_members` row (constraint trigger); removing a member leaves zero rows for that user in that workspace; `removed` users' JWTs still carry no authority because RLS never reads JWT roles.

Actor model (Fable H1): functions executable by `authenticated` use `auth.uid()` and never take an actor parameter; functions that take `p_actor_user_id` live in `workflow`, are executable by `service_role` only, set the transaction-local actor, and re-verify capability in SQL. Supabase docs say `auth.uid()` returns null when the request carries no user token; that a definer function does not change this is an inference to be tested (Phase 2). Catalog test enforces the split. Default function privileges are revoked in every schema (Supabase default: "New functions are callable by every role").

JWT note: we do **not** put roles/tenants in JWT claims for authorization (stale until refresh; spec forbids user-metadata auth). A custom access token hook is therefore not needed for MVP. (Docs verified: hook signature `public.custom_access_token_hook(event jsonb) returns jsonb`; unused.)

## 3. Permission matrix

Legend: ● allowed · ○ read only · ◐ limited (see note) · — denied. Roles: **O**wner, **A**dmin, **B**ookkeeper, **Ac**countant, **V**iewer. Source: spec Parts 6.2, 6.4, 33–35 plus decisions below. This table is the seed for `packages/domain/permissions`.

| Capability | O | A | B | Ac | V |
|---|---|---|---|---|---|
| Workspace: rename, settings | ● | ◐¹ | — | — | — |
| Workspace: delete / close | ● | — | — | — | — |
| Ownership transfer | ● | — | — | — | — |
| Billing & subscription | ● | — | — | — | — |
| Security settings (MFA policy, support grants) | ● | — | — | — | — |
| Invite/remove/change members | ● | ◐² | — | — | — |
| Corporation legal settings (name, BN, fiscal year, GST method, registration) | ● | ● | — | — | — |
| Corporation operational settings (categories, numbering formats) | ● | ● | — | — | — |
| Clients, contacts | ● | ● | ● | ○ | ○ |
| Contracts | ● | ● | ○ | ○ | ○ |
| Time entries | ● | ● | ● | ○ | ○ |
| Suppliers | ● | ● | ● | ○ | ○ |
| Invoice create/edit draft, issue, record payment | ● | ● | ● | ○ | ○ |
| Void invoice, issue credit note, write-off | ● | ● | — | ● | — |
| Expenses create/edit, receipts | ● | ● | ● | ○ | ○ |
| Mark expense reviewed / clear "accountant review required" | — | — | — | ● | — |
| Mileage, vehicles | ● | ● | ● | ○ | ○ |
| Bank accounts (records) create/edit | ● | ● | — | ● | — |
| Loans and corporate-tax instalments (record payments) | ● | ● | — | ● | — |
| Manual reconciliation | ● | ● | ● | ● | — |
| Shareholder loan quick actions | ● | ● | ● | ● | — |
| Shareholders (records) | ● | ● | — | ● | — |
| Employees, payroll runs (create/approve) | ● | ● | — | ◐³ | — |
| Payroll data visibility | ● | ● | ○ | ○ | — |
| Dividends declare/settle | ● | ● | — | — | — |
| Dividends visibility | ● | ● | ○ | ○ | — |
| GST/HST: prepare worksheet | ● | ● | ● | ● | ○ |
| GST/HST: mark filed (locks period) | ● | ● | — | ● | — |
| Post adjusting journal entry | ● | — | — | ● | — |
| Lock period (manual) | ● | — | — | ● | — |
| Unlock period (reason required, audited) | ● | — | — | ● | — |
| Year-end close | ● | — | — | ● | — |
| Opening balances (set/edit) | ● | ● | — | ● | — |
| Reports: view (P&L, BS, TB, GL, aging, GST) | ● | ● | ● | ● | ◐⁴ |
| Year-end package, CSV/PDF exports | ● | ● | ● | ● | — |
| Documents upload/rename/archive | ● | ● | ● | ● | — |
| Documents view | ● | ● | ● | ● | ◐⁴ |
| Tasks | ● | ● | ● | ● | ○ |
| Audit log view | ● | ● | — | ● | — |
| CSV import (create batch / reverse) | ● | ● | ● | — | — |
| Delete any financial record | — | — | — | — | — |
| Archive client/contract/supplier | ● | ● | — | — | — |

Notes: ¹ Admin: workspace display settings only. ² Admin may manage Bookkeeper and Viewer, never Owner/Admin/Accountant seats (accountant seats are owner-invited, free, uncounted). ³ Accountant may mark payroll items reviewed and post adjusting entries; may not create or approve runs. ⁴ Viewer sees business records and reports for **non-sensitive** categories only: no payroll, dividends, shareholder loan, bank balances, audit; the exact list is **OPEN-QUESTIONS OQ-3** (owner decision) — the default shown is the conservative one.

Corporation scoping: for `corporation_scope='selected'` members, capabilities apply only to corporations with a `corporation_members` row. A Bookkeeper on Corporation 1 therefore has no row for Corporation 2 → every RLS probe returns nothing.

## 4. Storage policies (private bucket `documents`)

Path convention: `<workspace_id>/<corporation_id>/<document_id>/<random>.<ext>`. A `documents` row (with `storage_path UNIQUE`) must exist for any readable object.

```sql
create or replace function private.safe_uuid(p text) returns uuid
language plpgsql immutable set search_path='' as $$
begin return p::uuid; exception when others then return null; end $$;

create policy documents_read on storage.objects for select to authenticated
using (
  bucket_id = 'documents'
  and exists (
    select 1 from public.documents d
    where d.storage_path = storage.objects.name
      and d.corporation_id = any ((select private.corporations_with('document.read')))
  )
);
-- No INSERT/UPDATE/DELETE policy for authenticated:
-- uploads go through server-issued signed upload URLs after a tenant + capability check;
-- overwrite/delete are impossible from clients.
```

- Bucket is private, `file_size_limit` and `allowed_mime_types` set at bucket level (PDF, JPG, PNG; verify option names in Phase 2) and re-validated server-side (magic bytes, size, extension). Content-Disposition forced to attachment for non-image types.
- Downloads: server issues `createSignedUrl(path, 60..300 s)` only after the capability check; signed URLs are never stored.
- Whether signed upload URLs bypass the storage RLS INSERT requirement, and their expiry, are **UNVERIFIED** (page not retrievable) → Phase 2 spike with a pgTAP/integration test that a path in another corporation cannot be written.
- Receipt retention: objects are never deleted while the document row is referenced by a retained financial record; deletion = status `archived`; physical purge only by the retention job.

## 5. Table classes and their policy shape

| Class | Tables | SELECT | INSERT/UPDATE | DELETE |
|---|---|---|---|---|
| Access | `workspaces`, `workspace_members`, `corporation_members`, `invitations` | member of workspace / own row | **none directly**; RPC only | none |
| Tenant business | clients … tasks, documents | `<module>.read` | `<module>.write`, immutability triggers | none (archive) |
| Tenant financial source — draftable | invoices, credit notes, expenses, payroll runs, dividends, GST/HST periods | `read` | `write` on draft only; workflow RPC for issue/post | none |
| Tenant financial source — workflow-only | payments, allocations, transfers, other income, remittances, filings, reconciliations, … (see §1.4) | `read` | **none** (workflow RPC only) | none |
| Ledger | accounts, journal_*, fiscal_periods | `ledger.read` | **none** (definer functions) | none |
| Audit | `audit.audit_logs` (via `audit_log_view`) | `audit.read` **per corporation**; null-corporation rows: all-scope Owner/Admin via `workspaces_with` (Fable H5) | none (definer `audit.log`) | none, triggers block |
| Global reference | `ref.*`, `plans` | all authenticated | none (migrations/platform) | none |
| Personal | `profiles`, `device_tokens`, `notifications` | own rows | own rows | own rows |
| Platform | `platform.*`, `ops.*` | none for tenants | none | none |

## 6. pgTAP test inventory (written in Phase 2; names fixed now)

`tenant_isolation_<table>` for every tenant table (two workspaces, two corporations in one workspace, five roles): cross-workspace select/insert/update/delete; cross-corporation within a workspace for `selected`-scope members; composite-FK rejection for every child table; removed-member zero-access; invitation misuse (expired, reused, wrong email, wrong workspace); role escalation (admin → owner; bookkeeper updates `corporation_members`); direct DML on ledger tables denied for `authenticated` and `service_role`; `security_invoker` views return no foreign rows; every `SECURITY DEFINER` function has `search_path` set and is not executable by `anon` (catalog test); every table in `public`/`ledger`/`audit` has RLS enabled and forced (catalog test that fails the build on a new table without RLS); policy-column index existence test; permission matrix drift test (DB vs TS).
