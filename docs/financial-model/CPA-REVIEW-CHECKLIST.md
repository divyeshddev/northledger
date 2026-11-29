# CPA review checklist

No CPA has been engaged (OQ-8). **Nothing in the product has been validated by a CPA.** This list is what a reviewer should be asked, in the order that blocks charging for the product first. Source of the calculation list: `docs/tax-rules/CALCULATION-BOUNDARIES.md` section 7 (rows 1 to 17). Open question detail: OQ-29, OQ-30 in `docs/implementation/OPEN-QUESTIONS.md`.

Sign off by writing the reviewer's name, date and scope on each line. A line without a name is not reviewed.

## A. Must be reviewed before any customer relies on the figure

| # | Item | What to confirm | Reviewer, date |
|---|---|---|---|
| 1 | GST/HST period rule and due dates (row 1) | Quarterly and annual periods follow the fiscal year; due date months; weekends and holidays; the screen wording "confirm" | |
| 2 | R13 posting of a return (row 7) | Collected, credits, net payable and refund sides; nil return; **where the retained Quick Method difference is recorded** | |
| 3 | Quick Method (rows 5, 6) | **The estimate flag stays OFF until this is signed.** Rates by province column, the 1% credit on the first $30,000 and its rounding, eligibility, the meaning of the remittance | |
| 4 | Net tax and late corrections (rows 2, 4) | Period attribution of late lines; what to do when the filed return differs from the ledger | |
| 5 | Payroll accounting (row 12) | Source deductions, employer contributions, accrued liabilities for other deductions and benefits; entry date | |
| 6 | Payroll sanity checks and remitter windows (rows 9, 11) | CPP and EI reference values for the tax year; accelerated 1 dates; quarterly remitter conditions (currently unverified); accelerated 2 not built | |
| 7 | EI for shareholders (row 10) | Review wording; nothing assumed | |
| 8 | Dividends (row 13) | Declaration, settlement, loan credit; eligible designation not checked; retained earnings sufficiency; cancellation | |
| 9 | Shareholder loan wording (row 15) | The advisory text and the loan account treatment | |
| 10 | Personal services business advisory (row 14) | The facts shown and the wording | |
| 11 | Year-end checklist (row 16) | Items listed, items marked not available | |
| 12 | Period locking (row 17) | Lock and unlock rules and audit | |

## B. Chart of accounts and reporting

- GIFI codes: all 29 codes were compared with RC4088(E) Rev. 23 by the builder (D-102); the **choice of code per account** is a suggestion and needs an accountant (OQ-29).
- Default categories and accounts, cash basis P&L (gated, OQ-21), year-end package.
- Posting rules R1 to R20 (ACCOUNTING-MODEL).

## C. Records and retention

- **Six year retention** (OQ-30, OQ-7): confirm the period and from when it runs; the workspace deletion workflow and the close workspace wording depend on it. Both are marked as needing owner or counsel review.

## D. Not built (the reviewer should not be asked to sign these)

Payroll withholding calculation, T4/T4A/ROE/T5 slips, instalments, corporate tax, PST and QST, amended returns, cash basis report as a shipped figure, foreign currency screens, GST34 line mapping.

## E. How to run the review cheaply

One session per group A item in the order given, with the owner present, using the live app on staging with seed data. Rates and rules live in effective dated `ref.*` tables with source and verification date, so a correction is a data change plus a version, not a code change. A paid engagement needs the owner's approval.
