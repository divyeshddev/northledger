# NorthLedger — Calculation Boundaries

**Status: DRAFT v0.2 (Phase 0, reconciled with Fable reviews 1–2; awaiting owner approval).** For every tax or accounting behaviour: what the product **calculates**, what it only **records**, what it **labels "accountant review required"**, and whether it may ship before external validation. Nothing is validated yet; **"validation owner" = CPA or payroll specialist engaged by the owner (OPEN-QUESTIONS OQ-8).** Source status per `CRA-REFERENCES.md`.

Rules for all rows: every estimate displays jurisdiction, tax year, rule version id, assumptions, calculation date, verification status and "This is an estimate, not tax advice" (CLAUDE.md §7). Rule values are `ref.tax_rule_versions` rows, never constants. A rule whose `verification_status ≠ 'verified'` cannot drive a posting or a user-visible figure without the *recordkeeping-only* UI mode.

Legend — **Calc**: computed by NorthLedger. **Record**: user-entered/system-recorded, no computation of tax. **Flag**: surfaced advisory/label. **Ship gate**: A = can ship once unit-tested and source verified by a human; B = needs CPA sign-off before use by customers; C = do not calculate in MVP (record/flag only).

## 1. GST/HST

| Behaviour | Treatment | Gate | Why / notes |
|---|---|---|---|
| Rate lookup by province and date | **Calc** from `ref.tax_jurisdictions` (effective-dated) | A | Rates model-extracted (CRA calculator page 2025-04-01); NS 14% from 2025-04-01 shows why dates matter. |
| Place of supply (services: recipient's province) | **Calc** a *proposal* from `clients.province_for_tax`, show reason, user override with recorded reason | B | Rule text model-extracted; edge cases (no Canadian address, mixed supplies, real property, travel) are not covered → Flag. Never assume the contractor's own province. |
| Non-resident / zero-rated supplies | **Flag** + user selects tax code; accountant review | C | Spec 14.3: decision, not automatic. |
| Tax on invoice lines; rounding | **Calc**: per invoice, per tax code group, `HALF_UP_CENTS` | B | Rounding convention is our choice, CRA acceptance not verified. Golden tests; CPA to confirm. |
| GST/HST collected = liability | Posting R1 (never revenue) | A | CLAUDE.md §8. |
| ITC on expenses (regular method) | **Calc** = tax × ITC % × business-use; restricted ITCs via rule (meals 50%) | B | Meals 50% model-extracted (2026-02-03). Passenger-vehicle ITC (breakpoints, cost limit; 2026 limit UNVERIFIED) → **Record/Flag only**, no auto-calc. Capital property ITC rules → Flag. |
| Recoverable ITC is not an expense | Posting R6 | A | |
| Quick Method remittance | **Calc** at period filing from versioned rates, 1% first-$30,000 credit, eligibility test | **B — do not ship** until the rate table is re-read from the live RC4058 page and a CPA signs off | Wrong rates misstate liability. Interim: Quick Method corporations get *recordkeeping-only* worksheet (collected, revenue, user-entered remittance) with a banner. |
| Quick Method income (collected − remitted) | Posting R13 | B | Treatment must be confirmed with CPA. |
| Accounting-method change | **Record**, effective at period start only | A | |
| Reporting-period generation, due dates | **Calc** from frequency + dates (1 month / 3 months rules, model-extracted) | A | Weekend/holiday shifting not implemented → Flag "confirm due date". |
| GST/HST worksheet (return line structure) | **Calc** from ledger with drill-down; snapshot at filing | B | Line mapping against current GST34 form to be verified (not looked up in Phase 0). |
| Filing a return | **Record** "marked filed" (+ date, confirmation no.). Never e-files. **Filed is final in the MVP; later corrections are attributed to the next open period and flagged; no amended returns.** | A | Fable R4 C1. |
| Instalments (GST/HST and corporate tax) | **Record** payments, **remind**; do not compute required amounts. Corporate-tax instalment and loan screens are in the first release as record-and-post only (D-34) | C | Eligibility test conflict (see references). |
| Bad debt GST adjustment, 100% method adjustment, rebates, self-assessment | **Flag** | C | |
| Small-supplier threshold | **Flag** advisory | A | model-extracted ($30,000 test); not a registration determination. |
| PST / QST | Not calculated; "tax not supported for this province" | C | Out of MVP. |
| Foreign-currency tax conversion | **Flag** accountant review | C | Conversion-rate rule not verified. |

## 2. Payroll and owner compensation

| Behaviour | Treatment | Gate | Notes |
|---|---|---|---|
| Payroll runs | **Record** user-entered gross, withholdings, employer cost, net; YTD totals | A | MVP is recordkeeping (spec 13.4). |
| Withholding calculation (income tax, CPP, CPP2, EI) | **C — not in MVP.** A future validated engine must reproduce CRA's T4127/PDOC outputs against a published test suite; may be a link-out to the official PDOC | C | Spec: do not claim a simple formula is authoritative. |
| CPP/EI maximums display (reference info) | **Show** as reference with source/date only | A | 2026 CPP/EI figures are model-extracted; the 2027 CPP row looked inconsistent → re-verify. |
| EI eligibility of a shareholder | **Record** reviewable field (`unreviewed`/`insurable`/`not_insurable` + reason) | A | CRA chart says > 40% voting controlling shareholder is not EI-insurable; spec: never assume. Legal basis UNVERIFIED. |
| Remittance due dates by remitter type | **Calc** due date from configured remitter type | B | Quarterly eligibility conditions UNVERIFIED; setting is user/accountant-owned. |
| T4/T4A/ROE/T5 slips | **Not generated.** T5 *status* tracked | C | Spec 13.4. |
| Salary vs dividend | Separate modules and tables; dividend never in payroll/expense accounts (R12) | A | pgTAP-enforced. |
| Dividend eligible/non-eligible | **Record** user-designated type; **Flag** that eligible designation has requirements | A | T5 box mapping (24–26 vs 10–12) is recorded text only. |
| Gross-up / dividend tax credit / owner personal tax | **Not calculated** | C | |
| Salary-vs-dividend optimisation, "tax saved" | **Never shown** | C | Would be personalised advice. |

## 3. Shareholder loan and benefits

| Behaviour | Treatment | Gate |
|---|---|---|
| Loan balance, statement, direction | **Calc** from ledger | A (accounting arithmetic) |
| Year-end debit balance advisory | **Flag** "may have tax consequences if not repaid within the required time; discuss with your accountant" (folio language model-extracted) | A |
| s.15(2) inclusion, s.80.4 deemed interest, repayment-series rules | **Not calculated** | C |
| Personal use of corporate funds | **Record** to loan (R8) | A |

## 4. Vehicles, mileage and capital assets

| Behaviour | Treatment | Gate |
|---|---|---|
| Distance, business-use % from log | **Calc** | A |
| Per-km allowance amount (personal vehicle) | **Calc** from `ref.vehicle_rate_rules` (2026: 73¢/67¢ model-extracted from two sources) | B — re-read live page; applies only to reasonable allowances to employees/shareholders |
| Actual vs allowance double-claim | **Flag** | A |
| CCA class cap ($39,000 for 2026), lease/interest limits | **Record** as reference; **Flag** when a passenger vehicle is capitalised/leased above limits | B |
| Capital asset register (cost, class suggestion, disposal) | **Record**; class suggestion = label | A |
| CCA, recapture, terminal loss, half-year rule | **Not calculated** | C |
| Loan principal never an expense | Posting design (no expense line type for principal) | A |
| Prepaid expenses | **Flag** (service period crossing year-end); no automatic allocation | A |

## 5. Income-tax labels

| Behaviour | Treatment | Gate |
|---|---|---|
| Meals & entertainment 50% | `deductible_percentage` default 50 as a **label/workpaper** attribute; ledger books 100% of the cost less restricted ITC | B (CPA confirm presentation; corporate source page not located) |
| "Potentially deductible", "Personal allocation required", category suggestions | **Flag** only; never change postings or claim CRA approval | A |
| Corporate tax estimate (T2, SBD, GRIP, instalment amounts) | **Not calculated** | C |
| PSB advisory | **Flag** from facts (one client, no other employees) | A (informational) |
| Year-end package GIFI summary | **Calc** sums by mapped GIFI; unmapped accounts listed | B — codes model-extracted; confirm against RC4088 PDF; CPA reviews mapping |

## 6. Calculations too risky to ship without external validation

1. Quick Method remittance and Quick Method income posting.
2. Any automatic payroll withholding/CPP/EI figure (not planned for MVP).
3. Place-of-supply proposals beyond the plain "recipient province, services" case.
4. GST/HST worksheet line mapping and rounding convention.
5. Per-km allowance postings and vehicle ITC/CCA limit flags.
6. GIFI mapping in the year-end package.
7. Cash-basis P&L by proportional settlement (ACCOUNTING-MODEL §6).
8. Retained-earnings/closing entry and opening-balance presentation.

9. The business-use split treatments (ACCOUNTING-MODEL §3.2), especially personal use of a corporation-owned vehicle (benefit vs loan).
10. Credit-note and overpayment postings (R4: `customer_credits`) and write-off GST handling (R5).
11. Closing-entry and reopen mechanics; T4/T5 tax-year derivation (calendar year of payment/credit); per-km 5,000 km tier per recipient.

Each is behind a feature flag defaulting to *recordkeeping-only* until its row in the CPA checklist (Phase 10) is signed. The CPA question list is OPEN-QUESTIONS OQ-22.
