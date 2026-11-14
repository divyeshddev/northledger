# PHASE 4 — LEDGER AND FINANCIAL WORKFLOWS

Paste into a new Claude Code session. Requires: Phase 3 complete.

---

Read `CLAUDE.md`, `STATUS.md` and `docs/financial-model/ACCOUNTING-MODEL.md` in full. From `docs/PRODUCT-SPEC.md` read Parts 10, 11, 12, 15.3, 33, 34 and the relevant tables in Part 18.

This phase is where NorthLedger becomes a financial system. Correctness matters more than speed. Build the ledger first, then the workflows that post to it.

## Build, in this order

**1. Ledger core**

- Chart of accounts seeded from the approved template for a Canadian-controlled private corporation, with GIFI mapping. Customizable, with system accounts protected.
- Journal entries and lines. A database-level guarantee that a posted entry balances. Posted entries immutable. Reversal and adjustment entries.
- A single posting service in `packages/domain` plus the database function that executes it atomically. Idempotency key per source document.
- Fiscal periods with open and locked states. Posting into a locked period is refused at the database level.
- Opening balances entry, including the shareholder loan opening balance.

**2. Bank and credit card accounts**

- Accounts as records linked to ledger accounts. Every payment in or out names the account it moved through.

**3. Invoicing and receivables**

- Invoice drafts with line items, tax per line from versioned rules and place of supply.
- "Add unbilled time" pulls time entries from Phase 3 into lines and marks them invoiced, so no entry can be billed twice.
- Issuing an invoice allocates a number safely under concurrency, freezes the document and posts to the ledger. Issued invoices are never silently edited.
- PDF generation, preview, download, mark sent, duplicate.
- Payments: partial and full, each tied to a bank account, posting to the ledger. Overpayments handled explicitly.
- Credit notes. Voiding with an audit trail and a reversing entry.
- Recurring invoice drafts from contracts, with duplicate prevention. Nothing is sent automatically.
- Other income and adjustments.
- Foreign-currency documents according to the approved currency policy.

**4. Expenses and receipts**

- Fast expense entry with supplier, category, tax code, business-use percentage, deductible percentage, current or capital classification and review status.
- "Paid by": a corporate bank or card account, or a shareholder personally. Shareholder-paid expenses post to the shareholder loan account.
- Restricted input tax credits and meal limits applied from versioned rules and labelled as estimates requiring review.
- Capital purchases go to the capital asset register, not to operating expenses.
- Receipts: multiple attachments, preview, download, receipt status.
- Customizable categories mapped to ledger accounts. Bulk categorization with a confirmation step.

**5. Vehicles and mileage**

- Vehicles, mileage log with odometer validation, automatic distance.
- Per-kilometre reimbursement for a personally owned vehicle, using effective-dated configurable rates, posting to the shareholder loan or a payable.

**6. Shareholder loan**

- A running statement per shareholder showing every movement and the balance, with a visible warning state when the shareholder owes the corporation, labelled for accountant review.

## Tests

- Unit tests for every calculation: line totals, tax rounding, business-use and deductible percentages, restricted credits, currency conversion, mileage.
- Ledger invariants as pgTAP tests: every entry balances; no entry can be changed after posting; no double posting from the same source; no posting into a locked period; the trial balance always sums to zero.
- A concurrency test proving two invoices issued at the same moment get different numbers.
- A test proving a time entry cannot be invoiced twice.
- A reconciliation test: after a scripted set of transactions, receivables in the ledger equal the sum of open invoice balances, and GST/HST payable equals tax on invoices minus eligible credits.
- Tenant and role tests for every new API resource.
- Playwright: create invoice from time, issue, PDF, partial payment, check balance; create expense paid personally, check the shareholder loan statement.

## Advisor checkpoints

- Fable reviews the posting rules table and the ledger migrations before any workflow is built on them.
- Consult Fable on any accounting treatment you are not certain of. Do not guess.
- Fable reviews the invariant and reconciliation test results before the phase is declared complete.

## Exit criteria

- All invariants and reconciliation tests pass in CI.
- No report or screen computes a financial total outside the domain package or the ledger views.
- `ACCOUNTING-MODEL.md` matches what was built.

## Finish

Update `STATUS.md` and `DECISIONS.md`. Hand-off report listing every accounting treatment that should be confirmed by a CPA. Stop.
