# PHASE 3 — CORE BUSINESS MANAGEMENT

Paste into a new Claude Code session. Requires: Phase 2 approved by the owner.

---

Read `CLAUDE.md`, `STATUS.md` and `docs/database/SCHEMA.md`. From `docs/PRODUCT-SPEC.md` read Parts 7.2, 9 (including time tracking), 16, 17 and the relevant tables in Part 18.

## Goal

A contractor can sign up, set up their corporation, and manage clients, contracts, time and documents. No money is recorded yet.

## Build

- The guided onboarding flow from Part 7.2, including the v2 additions (GST/HST accounting method, bank accounts, shareholders, opening balances captured for later posting). Skippable optional steps, resumable later.
- Corporation settings: legal details, fiscal year, GST/HST registration, reporting preference, payroll account status.
- Shareholders: name, share class, ownership percentage, effective dates.
- Clients with multiple contacts, search, filter, archive, and the tabbed detail page. Tabs for records that do not exist yet (invoices) appear only when built.
- Contracts: all types and billing models, recurring settings, renewal reminders, status, related documents.
- Time tracking: entries by date and contract in hours or days, billable flag, description, status. A weekly entry view that is fast to fill in. Entries will feed invoices in Phase 4.
- Suppliers as a managed list.
- Document library: upload, preview, download, rename, tags, search, filter, links to clients and contracts, using the private storage built in Phase 2.
- Activity history on clients and contracts from the audit log.
- Every feature exposed through `/api/v1` and covered by the shared validation schemas.

## Not in this phase

Invoices, payments, expenses, ledger, tax, reports, tasks and reminders UI.

## Tests

- Unit tests for contract billing rules and time totals.
- Integration tests for each API resource, including tenant and role checks on every one.
- pgTAP tests proving a contact, contract, time entry or document cannot reference a parent in another corporation.
- Playwright: register, onboard, create client, contact, contract, time entries, upload a document.

## Advisor checkpoints

- Consult Fable before any schema change that differs from the approved schema.
- Consult Fable before declaring the phase complete.

## Exit criteria

- All tests pass in CI, including the Phase 2 security suite, which must still pass unchanged.
- Each screen reviewed by screenshot at three widths and both themes.
- Loading, empty and error states exist for every list and form.

## Finish

Update `STATUS.md` and `DECISIONS.md`. Hand-off report. Stop.
