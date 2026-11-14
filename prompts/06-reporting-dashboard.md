# PHASE 6 — REPORTING, DASHBOARD AND YEAR-END PACKAGE

Paste into a new Claude Code session. Requires: Phase 5 complete.

---

Read `CLAUDE.md`, `STATUS.md` and `docs/financial-model/ACCOUNTING-MODEL.md`. From `docs/PRODUCT-SPEC.md` read Parts 8, 15 and 32.

## Goal

The owner opens NorthLedger on Monday morning and understands their corporation in one screen. Their accountant receives a clean year-end package. Every number ties back to the ledger.

## Build

**One reporting layer**

- A single reporting module in `packages/domain`, backed by ledger views. The dashboard, every report and every export call it. No component computes its own totals.
- Cash and accrual bases where the data supports them.

**Reports**

- Profit and Loss.
- Balance Sheet.
- Trial Balance.
- General Ledger detail, with drill-down from any figure to its journal entries and source documents.
- Accounts receivable aging and outstanding invoices.
- Income by client, contract, month and year.
- Expenses by category, supplier, month, business-use percentage, receipt status and tax treatment.
- Compensation: salary, deductions, employer costs and dividends, kept separate.
- Shareholder loan statement.
- Vehicle and mileage.
- GST/HST by period.
- Capital asset register.

**Dashboard**

- The metrics, period selector, charts and insights from Part 8, including the v2 additions (shareholder loan balance, bank balances per books, unbilled time).
- Deterministic insight rules only: overdue invoices, contracts near expiry, expenses missing receipts, upcoming filings, unusual expense changes, shareholder loan in debit.
- Empty states that guide a new user. No sample numbers on a real account.

**Year-end accountant package**

- One export for a chosen fiscal year containing everything in Part 15.2 plus trial balance, general ledger, balance sheet, shareholder loan statement and a GIFI-mapped summary.
- CSV for every report and a formatted PDF pack, each with corporation details, period, basis, currency, generation time and calculation notes.
- A receipt index that links each expense to its attachments.
- Exports are audited and permission-checked.

## Tests

- For a scripted dataset with known answers, every report matches expected values to the cent.
- Cross-report consistency: P&L net income equals the change in retained earnings on the balance sheet (before dividends); the balance sheet balances; receivables on the balance sheet equal the aging report; GST/HST on the balance sheet equals the GST/HST report.
- Dashboard figures equal the corresponding report figures for the same period.
- CSV and PDF totals equal on-screen totals.
- Period selector boundaries for calendar and non-calendar fiscal years.
- Performance: reports stay fast with a realistic volume (several years of transactions for one corporation). Add indexes or materialized summaries where needed and document them.
- Unauthorized export attempts fail.

## Advisor checkpoints

- Fable reviews the reporting views and the consistency tests.
- Fable review before declaring the phase complete.

## Exit criteria

- All consistency tests pass in CI.
- Charts are readable in both themes and do not rely on colour alone.
- The year-end package is something you would be comfortable sending to a CPA.

## Finish

Update `STATUS.md`. Hand-off report. Recommend that the owner sends a sample year-end package to an accountant for feedback. Stop.
