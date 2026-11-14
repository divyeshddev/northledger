# PHASE 5 — COMPENSATION AND TAX TRACKING

Paste into a new Claude Code session. Requires: Phase 4 complete.

---

Read `CLAUDE.md`, `STATUS.md`, `docs/tax-rules/CALCULATION-BOUNDARIES.md` and `docs/tax-rules/CRA-REFERENCES.md`. From `docs/PRODUCT-SPEC.md` read Parts 13, 14, 23, 35 and the relevant tables in Part 18.

The rule for this phase: **record reliably, estimate cautiously, never present an estimate as an authoritative figure.**

## Build

**Payroll recordkeeping**

- Employees and payroll profiles. No SIN storage.
- Payroll runs with user-entered gross pay, withholdings, CPP, additional CPP, EI, other deductions, employer amounts and net pay. Statuses: draft, reviewed, approved, paid, reversed.
- Posting to the ledger: salary expense, employer contributions, source-deduction liabilities, cash.
- Remittance tracking: what is owed to the CRA from payroll, due dates, recorded payments.
- Year-to-date summaries and history.
- EI eligibility as a reviewable field. No assumption either way for shareholders.
- **No automatic payroll calculator in this phase.** Entry is manual, with a link to the CRA payroll deductions online calculator. Sanity warnings are allowed (for example, net pay does not equal gross less deductions).

**Dividends**

- Dividend records by shareholder: declaration date, payment date, eligible or non-eligible, resolution document, T5 preparation status.
- Posting: a reduction of retained earnings, settled by bank payment or by credit to the shareholder loan. Never an expense. Never run through payroll.

**GST/HST**

- Versioned, effective-dated tax rates by province with source and verification date.
- Registration settings, filing frequency, and accounting method: regular or Quick Method.
- Filing periods generated from the settings, with due dates.
- For each period, a worksheet built from the ledger: tax collected, eligible input tax credits, restricted amounts, net tax estimate, with drill-down to the source transactions. Quick Method periods use the Quick Method calculation from versioned rules.
- Recording a filing locks the period. Recording the payment or refund posts to the ledger.
- Small-supplier threshold shown as an advisory only.

**Period locking and year-end**

- Lock and unlock periods by role, with reasons, fully audited.
- A year-end checklist: unreconciled items, expenses missing receipts, items flagged for accountant review, shareholder loan balance, unfiled GST/HST periods.

**Advisories**

- A personal services business risk advisory driven by simple facts (single client, no employees), worded as "discuss with your accountant", never as a determination.

**Transparency**

- Every estimate displays jurisdiction, tax year, rule version, calculation date, assumptions, and that it is an estimate.

## Tests

- Unit tests for GST/HST by province, place of supply, regular and Quick Method, rounding, period boundaries for monthly, quarterly and annual filers, and non-calendar fiscal years.
- Tests that changing a tax rate on an effective date changes only transactions on or after that date.
- Ledger tests: a dividend never touches an expense account; a payroll run balances; locked periods refuse all postings.
- Tenant and role tests for every new API resource.
- Playwright: record a salary run and a dividend separately and confirm they appear separately everywhere; complete a GST/HST period and confirm it locks.

## Advisor checkpoints

- Fable reviews the GST/HST model and worksheet logic before it is built into the UI.
- Fable reviews every place a tax figure is shown, checking that nothing overstates its authority.
- Fable review before declaring the phase complete.

## Exit criteria

- All tests pass in CI.
- `CALCULATION-BOUNDARIES.md` lists every calculation, its source, its verification status and whether a CPA has validated it. Unvalidated items are labelled as such in the product.

## Finish

Update `STATUS.md`. Hand-off report with the list of items a CPA must review before launch. Stop.
