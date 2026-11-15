# NorthLedger — Accounting Model

**Status: DRAFT v0.2 (Phase 0). Incorporates Fable Review 1 and Review 2 (see FABLE-REVIEWS.md resolutions). §4 and §5 now match the Phase 2b build: where §5's text differs, §5.1 "As built" is the truth (DECISIONS D-64 to D-73).** Not CPA-validated. Every treatment here carries a verification status in `docs/tax-rules/CALCULATION-BOUNDARIES.md`. NorthLedger is a recordkeeping and reporting product; nothing here is tax advice.

## 1. Principles

1. **One ledger, one write path.** Double-entry; the ledger is the only source of financial figures. Reports, dashboard and period worksheets are views over it (CLAUDE.md §7).
2. **Posted entries are immutable.** Corrections are reversals or adjustments. There are no drafts in the ledger: drafts live on source documents.
3. **Posting rules live once, in TypeScript** (`packages/domain/accounting`), one pure builder per source event, returning a balanced entry proposal. The database never re-derives economics; it enforces invariants and **control totals** (§5).
4. **Ledger books economics, not tax-return adjustments.** `deductible_percentage`, "potentially deductible", M-1-style items never change postings. They feed an accountant workpaper report only.
5. **Everything is CAD in the ledger** (§8). Amounts are rounded to cents at posting by named rules; no later re-rounding.

## 2. Chart of accounts (default, seeded per corporation)

System accounts carry a stable `system_key`; postings reference `system_key`, never a numeric code. Users may rename and add accounts; system accounts cannot be deleted or deactivated while referenced.

GIFI: codes are from the CRA RC4088 code list as reported by the lookup agent on 2026-11-13 from the HTML guide (Rev. 23), **model-extracted — confirm each against the PDF (`rc4088-23e.pdf`) before the seed migration**. Accounts without a verified code are stored as **unmapped** and listed as such in the year-end package. No codes are invented.

| Code | system_key | Name | Type | GIFI (status) |
|---|---|---|---|---|
| 1010+ | `bank:<bank_account_id>` | Each bank account (one ledger account per record) | asset | 1000 Cash and deposits (model-extracted) |
| 1100 | `ar` | Accounts receivable | asset | 1060 (model-extracted) |
| 1210 | `itc_receivable` | GST/HST input tax credits receivable | asset | 1066 "Taxes receivable" (no dedicated GST code; model-extracted) |
| 1500–1590 | `capital_assets` (+ class sub-accounts) | Capital assets at cost | asset | e.g. 1740 equipment (class mapping per asset type: unverified) |
| 2100 | `ap` | Accounts payable | liability | 2620 (model-extracted) |
| 2110+ | `card:<bank_account_id>` | Credit cards | liability | unmapped until verified |
| 2150 | `unapplied_receipts` | Unapplied customer receipts | liability | unmapped |
| 2120 | `accrued_liabilities` | Accrued liabilities (manually postable) | liability | 2620 (model-extracted) |
| 2200 | `employee_reimb_payable` | Employee reimbursements payable | liability | unmapped |
| 2310 | `gst_collected` | GST/HST collected on sales (control) | liability | 2680 "Taxes payable" (model-extracted) |
| 2320 | `gst_net_payable` | GST/HST payable to CRA (net, after filing) | liability | 2680 |
| 2410 | `payroll_deductions` | Payroll source deductions payable | liability | unmapped |
| 2420 | `employer_contrib_payable` | Employer CPP/EI payable | liability | unmapped |
| 2430 | `net_pay_payable` | Net pay payable | liability | unmapped |
| 2500 | `dividends_payable` | Dividends payable | liability | unmapped |
| 2600 | `shareholder_loan_parent` | Shareholder loans (header) | liability | n/a |
| 2610+ | `shareholder_loan:<shareholder_id>` | One per shareholder (credit = corporation owes shareholder) | liability, **sign-dynamic** | credit balance → 2780 "Due to shareholder(s)/director(s)"; debit balance → 1300 "Due from shareholder(s)/director(s)" (model-extracted) |
| 3100 | `share_capital` | Share capital | equity | 3500 Common shares (model-extracted) |
| 3600 | `retained_earnings` | Retained earnings | equity | 3600 (model-extracted) |
| 3700 | `dividends_declared` | Dividends declared (closes to RE) | equity | 3700 (model-extracted) |
| 3900 | `opening_balance_equity` | Opening balance equity (must be reviewed to zero or reassigned) | equity | unmapped |
| 4000 | `revenue_services` | Professional/contract revenue | revenue | 8000 Trade sales of goods and services (model-extracted) |
| 4800 | `other_income` | Other income | revenue | unmapped |
| 4810 | `quick_method_income` | GST/HST Quick Method retained difference | revenue | unmapped |
| 4850 | `fx_gain` | Realized foreign exchange gain | revenue | unmapped |
| 5000+ | `cogs_*` | Cost of goods sold (optional) | expense | unmapped |
| 6100 | `salaries` | Salaries and wages | expense | 9060 (model-extracted) |
| 6110/6120/6130 | `employer_cpp`/`employer_ei`/`employer_benefits` | Employer contributions | expense | unmapped |
| 6200–6890 | category accounts | One per default expense category (Part 11): office, professional fees (8860), software, marketing, vehicle, travel, meals (8523 under advertising & promotion), bank charges (8710), rent (8910), office expenses (8810), … | expense | per row; **vehicle main code unverified** |
| 6700 | `bad_debt` | Bad debts / write-offs | expense | unmapped |
| 6850 | `fx_loss` | Realized foreign exchange loss | expense | unmapped |

**Account codes chosen in Phase 2b where this table gave none: `vehicle_allowance` 6150, `loan_interest` 6860 (codes are user-renamable and not authoritative).**

**Added after Fable R2 (H7, M6):** `customer_credits` 2160 (liability; unapplied credit notes/overpayment credit) · `loans_payable` 2700 (liability; advance: Dr bank, Cr loan; payment split into **principal** Dr loan and **interest** Dr `loan_interest` expense — principal is never an expense) · `corp_tax_instalments` 1230 (asset), `corp_tax_payable` 2330 (liability), `income_tax_expense` 7900 · `accumulated_amortization` 1590 (contra-asset) and `amortization_expense` 6950 (postings by accountant adjustment in the MVP; no automatic amortization/CCA) · `benefit_review` 6980 (expense holding personal-use benefits the corporation bears, flagged for accountant — §3.2). **Loans and corporate-tax instalments are in the first release (owner, D-34)** as record-and-post workflows: R21 loan advance (Dr `bank`, Cr `loans_payable`), R22 loan payment (Dr `loans_payable` principal, Dr `loan_interest` interest, Cr `bank`; principal is never an expense), R23 corporate-tax instalment payment (Dr `corp_tax_instalments`, Cr `bank`; year-end tax expense/payable are accountant adjusting entries). Workflow functions `workflow.record_loan_advance`, `record_loan_payment`, `record_corp_tax_instalment`, each with a control-total verifier. **Required instalment amounts are not calculated** (CALCULATION-BOUNDARIES: record and remind only).

**`accounts.allow_manual_posting`** (Fable R2 H3): false for `ar`, `ap`, `unapplied_receipts`, `customer_credits`, `gst_collected`, `itc_receivable`, `gst_net_payable`, `quick_method_income`, `payroll_deductions`, `employer_contrib_payable`, `net_pay_payable`, `dividends_payable`, `dividends_declared` and the `shareholder_loan_parent` header (14 in the seed) (free-form adjustments cannot use them; the workflow functions can). **`shareholder_loan:*` accounts stay manually postable** (the commonest year-end reclass is a loan correction) but every line on them must carry `shareholder_id` (CHECK trigger). To give accountants a legitimate route for routine entries, two additions: a manually postable **`accrued_liabilities`** account (2120; year-end accruals, unrecorded liabilities) and a typed **GST/HST adjustment workflow** (`workflow.post_gst_adjustment`; spec 14.3) that posts a labelled correction to the GST control accounts in the **next open period** with a reason and accountant-review flag.

There is **no suspense account**: every workflow posts complete entries or refuses.

### 3.2 Business-use split — the single rule (Fable R2 C1)

For any expense with `business_use_percentage` p < 100: **only the business share reaches an expense (or capital asset) account and the ITC.** Business share of net cost and of unrecoverable tax = p; recoverable ITC = tax × `itc_eligible_percentage` × p. The personal share follows `expenses.personal_share_treatment`:
- **Corporate-paid, `charge_shareholder` (default for personally-owned or non-vehicle items):** personal share debits `shareholder_loan:<shareholder_id>`; credit total to bank/card.
- **Corporate-paid, `corporation_bears_review` (default for corporation-owned or leased vehicles):** personal share debits `benefit_review` and the expense is flagged *accountant review required* (possible taxable benefit; nothing is calculated). *Verify with CPA that personal use of a corporation-owned vehicle is normally a taxable benefit, not a loan charge.*
- **Shareholder-paid (R7) or employee-paid (R7b):** credit the loan/payable with the **business share only**; the personal share is never recorded.
A pgTAP/golden test asserts that for every p the three treatments post the same expense, ITC and credits, and that no personal share ever lands in an operating expense account.

## 3. Posting rules

Notation: Dr/Cr in CAD. "Net" excludes tax. The idempotency key is `corp:source_type:source_id:event`, and **every repeatable event has its own source row** (Fable R2 H1): payment-allocation rows, expense-payment rows, GST/HST filing rows, opening-balance-set versions and fiscal-year-closing rows are themselves source documents. So a legitimate repeat (second allocation of one payment, partial expense payments, re-filing after an unlock, reposted opening balances, re-closing a reopened year) gets a new key, while a true duplicate still collides. No `[:n]` suffix exists. Each rule is a pure function in `packages/domain/accounting/rules/*` with golden-file tests. Rounding mode names: `HALF_UP_CENTS`.

| # | Source / event | Debits | Credits | Notes |
|---|---|---|---|---|
| R1 | Invoice `issue` | `ar` (total); | `revenue_*` per line (net); `gst_collected` (tax) | Same under regular and Quick Method (true-up at filing, R13). **GST/HST registration is looked up by invoice date (Fable R2 H6): an unregistered corporation charges no tax, so there is no `gst_collected` line.** Revenue lines carry `tax_code` including jurisdiction and rate (needed for Quick Method rates). Foreign: CAD at confirmed rate; `foreign_amount` and rate on lines. Document amounts are `numeric(19,2)`; tax is computed per tax-code group and allocated to lines by largest remainder (M4). |
| R2 | Invoice `void` | reversal of R1 (all lines flipped), kind `reversal`, dated at void date | | `UNIQUE(reverses_entry_id)`: one reversal. Time entries released by the workflow. **If the invoice's issue date is in a locked period, void is refused** (Fable R2 H5): the user issues a credit note dated in an open period. Every reversal is dated in an open period, never back-dated. |
| R3 | Payment `receive` (+ allocations) | `bank:<id>` (CAD value received); | `ar` for allocated amount at **invoice's carrying rate**; `unapplied_receipts` for unallocated remainder; `fx_gain` / Dr `fx_loss` for rate difference | Allocation to an invoice later: event `allocate`: Dr `unapplied_receipts`, Cr `ar`. |
| R4 | Credit note `issue` | `revenue_*` per line; `gst_collected` | `ar` for the portion **applied** to open invoices (`credit_note_applications` rows); `customer_credits` for any **unapplied** portion (Fable R2 M6) | Keeps A/R = Σ open invoice balances. Later application: Dr `customer_credits`, Cr `ar`. **Refund** of an unapplied credit or an overpayment: Dr `customer_credits` / `unapplied_receipts`, Cr `bank`. |
| R5 | Write-off | `bad_debt` (gross) | `ar` | **Always flagged review_required.** GST/HST bad-debt adjustment is not computed (accountant matter). |
| R6 | Expense `post`, paid by **bank/credit card/unpaid** | expense or `capital_assets` (**business share** of net + unrecoverable tax, §3.2); `itc_receivable` (recoverable ITC on the business share); personal share per §3.2 (`shareholder_loan:<id>` or `benefit_review`) when business use < 100% | `bank:<id>` / `card:<id>` / `ap` (unpaid or future payment date) (total paid) | **Registration is looked up by expense date (Fable R2 H6): if the corporation is not GST/HST-registered, `itc_receivable` is 0 and all tax stays in the expense/asset cost.** ITC = tax × `itc_eligible_percentage` × business share; restricted credits (meals) are rule-driven (`ref.tax_rule_versions`); under **Quick Method** ITC on operating expenses = 0, ITC on capital property purchases kept (rule). Unrecoverable tax is **part of the expense/asset cost** (not a separate account). Foreign currency: CAD at the confirmed rate. |
| R6b | Expense `pay` (when posted as AP) | `ap` | `bank`/`card`; FX difference to `fx_gain/fx_loss` | |
| R7 | Expense paid **personally by shareholder** | as R6 debits (**business share only**, §3.2) | `shareholder_loan:<id>` (**business share only**) | The personal share is the shareholder's own cost: it never reaches the books. ITC claimable if documents support (flag). |
| R7b | Expense paid **by employee** | as R6 debits | `employee_reimb_payable` | Reimbursement: Dr `employee_reimb_payable`, Cr `bank`. |
| R8 | "This was personal" (corporate funds) | `shareholder_loan:<id>` | `bank`/`card` | No expense, no ITC. |
| R8b | Partial business use, corporate-paid | expense (business % of net + unrecoverable tax); `itc_receivable` (business share of recoverable ITC); personal share per the stored **personal-share treatment** (§3.2): `shareholder_loan:<id>` **or** `benefit_review` account | `bank`/`card` (total) | §3.2 is the single rule. |
| R9 | "I put money in" | `bank` | `shareholder_loan:<id>` | |
| R9b | "I took money out" (loan) | `shareholder_loan:<id>` | `bank` | A bank withdrawal **must** be classified as salary (payroll workflow), dividend (R12), reimbursement (R7b), or loan (R9b). No unclassified owner draw exists in the workflow layer. |
| R10 | Mileage allowance (personal vehicle) | `vehicle_allowance` expense (km × prescribed-rate rule version, tiered) | `shareholder_loan` or `employee_reimb_payable` | **No ITC** in MVP (flag for review). Warn if actual vehicle expenses claimed for the same vehicle/period (spec 12.5). |
| R11a | Payroll run `approve` | `salaries` (gross); `employer_cpp`, `employer_ei`, `employer_benefits` | `payroll_deductions` (employee tax + EE CPP + EE EI + other deductions); `employer_contrib_payable`; `net_pay_payable` | Recordkeeping only: amounts are user-entered (or from a validated calc later). |
| R11b | Payroll `pay` | `net_pay_payable` | `bank` or `shareholder_loan` (net credited rather than paid) | |
| R11c | Payroll remittance | `payroll_deductions`, `employer_contrib_payable` | `bank` | Due date from remitter-type rule (unverified detail → configurable). |
| R12a | Dividend `declare` | `dividends_declared` | `dividends_payable` | **Never** touches `salaries`/payroll/expense accounts (pgTAP asserts no expense account appears on a dividend entry). No CPP/EI/withholding. |
| R12b | Dividend `settle` by bank | `dividends_payable` | `bank` | |
| R12c | Dividend `settle` by loan credit | `dividends_payable` | `shareholder_loan:<id>` | "Dividend credited, not paid." |
| R13 | **GST/HST period filed** (see §4) | `gst_collected` (period balance) | `itc_receivable` (ITC claimed); `gst_net_payable` (net owing); under Quick: `quick_method_income` | Posted in the same transaction that sets the period to `filed` and locks it. **Filing is final in the MVP (no amended filing); control totals group lines by `gst_hst_period_id`, excluding filing entries (Fable R4 C1).** |
| R13b | GST/HST remittance / refund / instalment | `gst_net_payable` (remit/instalment) | `bank` | Refund received: reverse. |
| R14 | Opening balances | per account | per account; balancing line to `opening_balance_equity` | Kind `opening`, dated at the start date; opening AR is entered as `is_opening` invoices (so aging works) and posts via the opening entry, not R1. Accountant may reverse and repost while the period is open. |
| R15 | Capital asset disposal | — (record only) | — | **Cut from automatic posting (Fable R2 M8):** once amortization exists a gain/loss from cost alone is wrong. The disposal date and proceeds are recorded and listed for the accountant, who posts an adjusting entry. |
| R16 | Transfer between accounts / card payment | destination | source | Never income/expense. |
| R17 | Other income | `bank` | `other_income`; `gst_collected` if taxable | |
| R18 | Year-end close | each revenue acct; `retained_earnings` | each expense acct; `dividends_declared`→ closed to `retained_earnings` | Kind `closing`; system-generated, reviewable before confirm. |
| R19 | Adjusting entry | free lines (≥2, balanced) | | Owner/Accountant only; kind `adjustment`; dated in an open month (unlock first if the month is locked, §4). Not allowed on `allow_manual_posting = false` accounts. |
| R20 | Reversal (generic) | mirror of target | | Kind `reversal`; used by payroll reversal, expense void, payment void. |

### 3.1 Variants that change the posting

- **Quick Method vs regular.** Method is looked up by *document date* in `corporation_gst_methods`. Invoice entries (R1) are identical. Expense ITC (R6) differs (above). At filing (R13): regular → Dr `gst_collected` X, Cr `itc_receivable` Y, Cr `gst_net_payable` X−Y. Quick → remittance R = rule-based % × GST-included revenue less the first-dollars credit; Dr `gst_collected` X, Cr `itc_receivable` Y (capital ITCs only), Cr `quick_method_income` (X−R), Cr `gst_net_payable` (R−Y). Both sum to X. Rates, the 1% credit on the first $30,000, and the $400,000 eligibility test are versioned rules; the values the lookup reported (model-extracted from RC4058, page dated 2025-07-21; services/HST-13% column 8.8%) are **not** to be coded until verified against the live page and signed off (CALCULATION-BOUNDARIES).
- **Paid-by type** drives the credit account (R6/R7/R7b/R8). CHECK constraint: exactly one paid-by target.
- **Dividend settlement method** drives R12b vs R12c.
- **Foreign currency**: R3/R6b realized FX; no unrealized revaluation (listed for the accountant).

## 4. Fiscal years, periods, locking (owner decision OQ-6: unlock and relock)

Tables: `ledger.fiscal_years (id, corporation_id, start_date, end_date, status [open, closed], closing_entry_id)` with an EXCLUDE overlap constraint (supports a short first year and a changed year-end); `ledger.fiscal_periods (fiscal_year_id, period_start, period_end, status [open, locked], lock_source [gst_hst_filed, manual, year_close], locked_by, locked_at, lock_reason, …)`. Periods are months. **There is no separate adjustment period** (an earlier draft proposed one; the owner chose the simpler unlock-and-relock model on 2026-11-13).

**Rules (spec Part 35):**
1. A month locks when its GST/HST return is recorded as filed, or manually by an Owner or Accountant. Locked = no posting dated in the month, no edit/void of documents dated in it, by any role, through any path (guards in §5).
2. **To correct a locked month, an Owner or Accountant unlocks it (reason required, audited, Owner notified), makes the correction (document change, void/credit note, or adjusting entry dated in that month), and relocks it.** The alternative is to date the correction in the next open month, as the spec says; the choice is the accountant's.
3. **Unlocking never un-files a GST/HST return (Fable R4 C1).** A filed return was sent to CRA and the app cannot take it back, so `gst_hst_periods.status = 'filed'` and its snapshot are **never changed by unlock**, and the MVP has no amended-return workflow. Instead every tax-coded journal line carries `gst_hst_period_id`, the GST/HST reporting period **in which it is reported**. The default is the period containing the line's date; **if that period is already filed, the workflow assigns the next open GST/HST period and flags the entry "accountant review required"** (late correction). The GST/HST worksheet, the R13 control totals and the GST/HST report group by `gst_hst_period_id` and exclude filing entries. *Verify with the CPA which corrections may be reported in a later period (OQ-22).* Invariant (tested): the lines attributed to a filed period always equal its stored snapshot. The unlock dialog says so in plain language: unlocking does not change what was filed with CRA; tax effects of the correction will be reported in the next open period; take advice from a certified CPA.
4. **Year-end:** the Accountant's adjusting entries are dated in the year and posted before the year is closed; any locked month they touch is unlocked first (rule 2).
5. **Close and reopen (Fable R4 H1/M2).** `fiscal_years.status` is `open` or `closed` (there is no `closing` status; the preview of the closing entry is a computation). `workflow.close_fiscal_year`, in **one transaction**, takes the period-row locks, unlocks the last month if locked, posts the closing entry (R18) dated at the year-end date through the ordinary `post_entry`, relocks every month in the year, sets the year `closed`, and writes lock events. **`post_entry` has no exception for any entry kind: nothing posts into a locked period.** Reopening is the same mechanism in reverse (reversal of the closing entry dated at year end), allowed only for the **latest** closed year, by Owner/Accountant with a reason.
6. **Lock history (Fable R4 M1).** `ledger.period_lock_events` is append-only: period, action (lock/unlock/relock), actor, reason, source, timestamp, and a **trial-balance snapshot** of the period at lock time. Relocking never overwrites earlier reasons.
7. **Prompts to relock (M4).** An unlocked month older than the configurable threshold shows as a dashboard insight and as a year-end checklist item ("unlocked periods to relock").
8. Dividend and payroll workflows keep their ordinary capabilities from the permission matrix at all times (OQ-23: the Accountant gains no new powers; moot under this design).

**Honest trade-off (accepted, Fable R4):** "locked" is a state an Owner/Accountant can deliberately reverse, with reason, audit, Owner notification and lock history. This is the specification's own wording. The filed-return fact is protected separately by rule 3.

## 5. Database enforcement of the single write path

Schemas: `ledger` (tables, `post_entry`; **not exposed**), `workflow` (exposed; RPC wrappers; `EXECUTE` granted **only** to `service_role`), `private` (helpers). `REVOKE ALL ON ledger.* FROM PUBLIC, anon, authenticated, service_role`; `EXECUTE` on `ledger.post_entry` to the function-owner role only.

**Actor model (Fable H1).** Functions executable by `authenticated` use `auth.uid()` and take no actor parameter. Functions executable by `service_role` take `p_actor_user_id` and `p_corporation_id`, begin with `select set_config('app.actor_id', p_actor::text, true)` (transaction-local), re-verify the actor holds the required capability in that corporation (via `corporation_members`) and that every referenced source row belongs to that corporation, and use `private.current_actor()` = `coalesce(auth.uid(), nullif(current_setting('app.actor_id', true), '')::uuid)`. Financial-table triggers raise if `current_actor()` is null. A catalog pgTAP test enforces: no function with an `actor` parameter is executable by `authenticated`/`anon`.

**Workflow RPCs (one per workflow, atomic):** `workflow.issue_invoice`, `void_invoice`, `issue_credit_note`, `record_payment`, `allocate_payment`, `post_expense`, `pay_expense`, `approve_payroll_run`, `pay_payroll_run`, `declare_dividend`, `settle_dividend`, `file_gst_period`, `shareholder_loan_action`, `set_opening_balances`, `post_adjustment`, `lock_period`, `unlock_period`, `close_fiscal_year`, `transfer`, `import_commit`. Each takes `(p_actor, p_corporation, p_doc_id, p_expected_row_version, p_idempotency_key, p_entry jsonb)`, and **first evaluates the same shared predicate as the RLS helper** — `private.workspace_entitled(workspace_id)` and `workspaces.status = 'active'` for write workflows (Fable completion check #13: suspended workspaces and lapsed subscriptions are read-only through the workflows too; exports remain allowed); in one transaction it (1) locks the source row `FOR UPDATE` and checks `row_version`, (2) checks state-transition legality, (3) allocates a number if applicable (`number_sequences` row lock), (4) calls `ledger.post_entry`, (5) updates the source row to its new status, (6) writes the audit row.

**C1 closure (Data API bypass).** Source tables (invoices, payments, expenses, payroll runs, dividends, credit notes, GST periods, …) allow `authenticated` DML only for `status = 'draft'` rows with null number (`WITH CHECK`), a `BEFORE INSERT/UPDATE` trigger rejects any status change not made under `workflow.*` (checks a transaction-local flag set only by those functions, which `authenticated` cannot call), and a pgTAP test per table proves `authenticated` cannot produce a non-draft row without a journal entry. **Classification (Fable R2 H2):** every financial table is either *draftable* (invoices, credit notes, expenses, payroll runs, dividends, GST/HST periods — drafts allowed, status changes only via workflow) or *workflow-only* (payments, payment/credit-note allocations, transfers, other income, payroll/GST remittances, instalments, reconciliations, mileage allowance postings, expense payments, filings, opening-balance sets, year closings): workflow-only tables grant **no INSERT/UPDATE/DELETE to `authenticated`**; rows appear only through `workflow.*`. The guard trigger identifies workflow context by `current_user` equal to a dedicated function-owner role (not a settable setting). Whether such a role can own `SECURITY DEFINER` functions on Supabase is a Phase 2 spike; if not, the fallback is a flag set only by a function whose `EXECUTE` is revoked from `authenticated`, verified by test.

**`ledger.post_entry(p_corporation, p_entry_date, p_kind, p_source_type, p_source_id, p_event, p_idempotency_key, p_lines jsonb, p_description, p_rule_code, p_rule_version, p_reverses_entry_id, p_fiscal_period_hint)`** (the payload hash is computed by the database, not passed; see §5.1):
1. Idempotency: look the key up first (replay fast path, no lock), later `INSERT … ON CONFLICT DO NOTHING` (target-less: key, source triple and one-reversal-per-entry are all unique) and re-select by key. Same `payload_hash` (computed by the database from the normalised payload) → return the existing entry id; different → raise `23505`; nothing found after a conflict means the entry was already reversed → raise.
2. Resolve the period by date; `SELECT … FROM ledger.fiscal_periods WHERE id = … FOR SHARE`; raise if `locked`. Lock/unlock take `FOR UPDATE` on the same row, so a post and a lock serialise: either the post commits first or it sees `locked` (READ COMMITTED re-reads the row after the wait).
3. Validate every `account_id` belongs to the corporation and is active; line shape CHECKs (`(debit=0) <> (credit=0)`), currency/foreign fields.
4. **Control totals** per `p_source_type` (verification function registered per type): invoice-issue → AR debit = Σ stored lines + tax; payment → bank debit = amount; expense → credit total = `total_amount` (×rate); dividend → payable = `gross_amount`; payroll → gross, deductions and net recomputed from stored items; GST filing → `gst_collected` debit = ledger balance of the period. Registry test: every `source_type` has a verifier.
   **Date and status assertions (Fable R2 H5):** the entry date must equal the source document's governing date (issue date, payment date, expense date, …) or, for reversals/voids, be a date in an **open** period; `post_entry` also checks `fiscal_years.status` and, for accounts with `allow_manual_posting = false`, that the caller is a registered workflow source type.
5. Insert lines; assert `Σdebit = Σcredit` and ≥ 2 lines in-function. A **deferred constraint trigger on `journal_entries`** (one evaluation per entry at COMMIT, after all its lines exist; Fable R2 L4) repeats the check as defence in depth. The ledger tables are plain (not partitioned) in MVP, so the partitioned-table restrictions for constraint triggers (UNVERIFIED in the docs) do not apply until partitioning is adopted.
5b. **Period guard on dated source tables (Fable R2 H5):** a `BEFORE INSERT/UPDATE` trigger on every dated source table — invoices, credit notes, payments, expenses, time entries, mileage logs, other income, payroll, dividends — rejects a row whose governing date falls in a locked period or a closed fiscal year (drafts may exist but cannot be issued; time and mileage cannot be created, edited or archived into locked months). Locking is therefore enforced at the source as well as at posting. **The guard is scoped to user-editable business columns** (governing date, amount, tax, account/category, party links, void/archive state). It does **not** reject workflow-driven changes that are legitimate in a locked month: derived bumps (`change_seq`, `updated_at`) caused by a payment or credit applied *today* to an older invoice, link-row writes, and status transitions made by `workflow.*` (for example billing unbilled time from a locked month onto a new invoice dated in an open month). Test inventory adds: *pay/credit an invoice dated in a locked month succeeds; bill locked-month time on an open-month invoice succeeds; edit the date or amount of a locked-month row fails for every role.*
6. Immutability: BEFORE UPDATE/DELETE/TRUNCATE triggers on both ledger tables raise (no exceptions); reversal is a new entry.

**Concurrency tests (pgTAP + a Node concurrency test):** 50 parallel posts with the same key → one entry; post racing `lock_period` → never lands in a locked period; two `issue_invoice` in parallel → distinct gapless numbers; unbalanced payload → nothing persists.

### 5.1 As built in Phase 2b (the deployed truth; differences from the text above)

- **Signature:** `ledger.post_entry(p_corporation, p_entry_date, p_kind, p_source_type, p_source_id, p_event, p_idempotency_key, p_lines jsonb, p_description, p_rule_code, p_rule_version, p_reverses_entry_id, p_fiscal_period_hint)`. There is **no `p_payload_hash`**: the database computes it. The idempotency key must equal `corporation:source_type:source_id:event` (derived and validated). Lines name accounts by `system_key` or `account_id`; amounts must have at most two decimals (never rounded); unknown fields are refused.
- **Order:** replay fast path (no lock) → period lookup with `FOR SHARE` (re-checking the key if the period is locked, so a retry that raced a lock gets the replay) → registry and kind → balance → reversal mirror → registered verifier → insert with a target-less `ON CONFLICT DO NOTHING` (any of the three uniques: key, source triple, one reversal per entry) → lines → balance assertion over stored rows. A **deferred constraint trigger** on `journal_entries` repeats the balance check at COMMIT (SECURITY DEFINER: it runs as the session role). Lines can be inserted only by the transaction that created the entry.
- **Registry:** `ledger.posting_sources (source_type, verifier regprocedure, allowed_kinds, may_post_restricted)`, written by migrations only. The verifier signature is `(corporation, source_id, event, entry_date, kind, normalised_lines jsonb) returns void`; it checks the source row's tenant, governing date and control totals. A catalog test checks every row has a verifier with that signature that no API role can execute. The registry holds `fiscal_year_closing` only; free-form `manual` entries are always kind `adjustment` and can never touch an `allow_manual_posting = false` account (the registry row decides for every other source, not a caller argument). **14** system accounts are restricted: the 13 listed in §2 plus the shareholder-loan header.
- **Reversals** are built by `ledger.reversal_lines` and must mirror the target on every dimension except `gst_hst_period_id`.
- **Locks:** `lock_period`, `unlock_period` (reason ≥ 5 characters, Owner notified, refused in a closed year), `relock_period` (needs an earlier unlock); every change writes a `period_lock_events` row with a trial-balance snapshot taken after the row lock. `close_fiscal_year` / `reopen_fiscal_year` are as §4 rule 5; years close in order; the latest closed year reopens by default and **an earlier closed year reopens only with the explicit `p_allow_earlier_year` option** (Owner notified, audited); **months stay locked after a reopen**; a month of a closed year is unlocked by reopening its year first.
- **Capabilities:** lock `period.lock` and unlock `period.unlock` (Owner, Accountant); close and reopen `year.close` (Owner, Accountant); generating a fiscal year `corporation.operational_settings` (Owner, Admin).
- **Errors:** `NL010` period locked, `NL011` fiscal year closed, `NL012` no fiscal period for the date, `NL013` entry not balanced; `22023` invalid input; `23505` conflicting key or already reversed; `42501` not allowed; `P0002` not found.
- **Provisioning:** a trigger on `public.corporations` seeds the 38 system accounts and the current and next fiscal years.

## 6. Reporting basis: cash from a single accrual ledger

There is one set of numbers: ledger lines. Accrual statements are direct sums over them.

- **Cash-basis P&L: kept in scope by the owner (D-34) but gated on CPA validation; until validated the product shows the cash-movement report only.** There is still no `reporting_basis` column (Fable R2 M7); it is a labelled view. Whether a corporation may report on a cash basis at all is a CPA question (OPEN-QUESTIONS OQ-9). If added later it is a *labelled derived view*, not a second ledger, as follows:
- **Design if added (not built in MVP):** a *derived view*, not a second ledger: for lines that originate from an invoice/credit note/expense, the P&L effect is recognised at **settlement dates in proportion to settlement** — `recognised(line, d) = line_amount × (settled_amount_to_date(source) / source_total)` using `payment_allocations`, `credit_note_applications` and expense payment events as the settlement table; entries with no settlement concept (adjustments, other income) recognise at entry date. Unsettled portions are therefore the accrual-minus-cash timing difference, which is listed as receivable/payable.
- Property tested: when every document is fully settled, cash-basis and accrual P&L are equal for the same range; the sum over time of recognised revenue equals ledger revenue (no double count).
- MVP ships accrual statements and a **cash-movement report** (bank-account ledger lines). The proportional cash-basis P&L ships in Phase 6 only if CPA review (OPEN-QUESTIONS OQ-9) agrees with the proportional-settlement convention; otherwise the report is labelled "cash received and paid" only.

### 6.1 Other Review 2 additions

- **Closing and reopening (M1):** reports exclude `kind = 'closing'` from P&L; a mid-year balance sheet shows "current-year earnings" computed from revenue/expense accounts; reopening a closed year reverses the closing entry (new `fiscal_year_closings` row) and re-closing creates another.
- **Tax years for slips (M2):** `tax_year` on dividends and payroll is **derived** from the payment/credit date's calendar year, not entered. (CRA wording on year of payment/credit for T4/T5: verify.)
- **Mileage allowance (M3):** the 5,000 km tier is applied per recipient per calendar year (*verify*); a non-employee recipient is flagged for accountant review.
- **FX residue (M5):** partial settlements can leave cents in A/R; on final settlement the residue is cleared to `fx_gain/fx_loss`. Unapplied receipts and credit notes are carried at the CAD value at receipt/issue and applied at that carrying value.
- **Presentation (M9):** sign-dependent presentation (shareholder loan → GIFI 1300 vs 2780, bank overdraft, net GST) is applied **per account at the report date and never netted across shareholders**.
- **Reproducibility (M12):** each `journal_entries` row stores `rule_code` and `rule_version` (the posting-rule builder version) so past entries can be explained after rules change.
- **Money scale (M4):** document amounts are `numeric(19,2)`; rates and FX `numeric(19,8)`; tax is computed per tax-code group and allocated to lines by largest remainder.
- **Offline (M11):** the mobile offline queue creates **drafts only**; "period locked" is an explicit conflict outcome shown to the user.

## 7. Revenue is never double counted

- Revenue exists only as credit lines on revenue accounts created by R1/R4/R17/R18. A payment never touches a revenue account (R3 credits `ar` or `unapplied_receipts`).
- Reports read ledger revenue accounts; there is no `income_entries`-style second source. `other_income` rows post to `other_income`/revenue accounts through R17 and are reported only from the ledger.
- Test: for any scripted sequence, `Σ revenue credits − Σ revenue debits` equals Σ issued invoice nets − Σ credit-note nets + other income.

## 8. Currency policy (for Fable review, as the spec requires)

- Functional currency CAD (`corporations.functional_currency`); ledger amounts are CAD `numeric(19,2)`.
- Foreign documents store `currency`, `exchange_rate` (`numeric(19,8)`), rate `source` and `rate_date`; the **user confirms** the rate (suggestion optional, with source/date; the provider is an open item — Bank of Canada rate source UNVERIFIED, Phase 4). CAD document total = `round(foreign_total × rate, 2)`; lines convert with largest-remainder allocation so line CAD sums equal the document CAD total (named rule `ALLOCATE_REMAINDER`).
- Settlement at a different rate → realized `fx_gain`/`fx_loss` (R3/R6b). Unrealized revaluation: out of scope; year-end package lists open foreign-currency AR/AP with foreign amount, CAD carrying value and rate.
- Tax (GST/HST) on a foreign-currency invoice is computed in the invoice currency and converted with the same rate (CRA conversion-rate rules not verified → accountant-review label on foreign-currency invoices carrying tax).

## 9. Invariants (automated tests, not intentions)

A/P (ledger) = Σ unpaid expense balances (view) · loans payable = Σ loan balances · every posted entry balances · posted entries/lines cannot be updated/deleted · same source event cannot post twice · nothing posts into a locked period · trial balance sums to zero after any scripted sequence · A/R ledger = Σ open invoice balances (view) = aging total · GST/HST accounts = GST/HST report · P&L net income movement = retained earnings movement before dividends · balance sheet balances · dividends never touch expense accounts · shareholder-loan statement equals ledger movement per shareholder · dashboard figure = report figure for the same period (same SQL view).


### 5.2 As built in Phase 4 (differences from §3 and §5 text; DECISIONS D-84 to D-98)

- **Posting sources registered** (each with a verifier that re-checks control totals): `invoice` (issue R1, void R2), `credit_note` (R4), `payment` (R3 receive), `payment_allocation` (R3 later allocation), `credit_note_application` (R4 later application), `expense` (post R6/R7/R8b, void), `expense_payment` (R6b), `other_income` (R17), `bank_transfer` (R16), `shareholder_loan_transaction` (R8 `personal_spend`, R9 `put_in`, R9b `took_out`), `opening_balance_set` (R14). Free-form adjusting entries use source `manual` (R19) through `workflow.post_adjustment`.
- **Lines are built in TypeScript** (`packages/domain/src/accounting/rules.ts`, one pure builder per rule, D-85) and passed to the workflow as `p_lines`; amounts come from `computeDocument` and `splitExpense`; the SQL verifiers re-check control totals.
- **Tax codes on documents:** `gst_hst`, `zero_rated`, `exempt`, `none`. Ledger lines carry `gst_hst:<province>:<rate>`. `gst_hst_period_id` is left null (no GST/HST period table yet).
- **Per-record accounts** `bank:<id>`, `card:<id>`, `shareholder_loan:<id>` are created in the first posting transaction (D-86); no per-client or per-supplier accounts.
- **Expense categories** are customisable and each maps to a non-system expense account (40 defaults per corporation, codes 6200 to 6872). A capital purchase debits `capital_assets` and adds a register row. Shareholder-paid expenses credit the loan with the business share only. Unpaid bills credit `ap`.
- **Built after D-101:** R5 write-off; payment void (reversal of R3 receipt and later allocations); R3r/R4r refund of unapplied receipts and credits (Dr `unapplied_receipts` or `customer_credits`, Cr bank). **Not built:** R7b employee-paid, R11 to R13 (payroll, dividends, GST filing), R15, R21 to R23 (loans, tax instalments), refunds, payment void, foreign currency (R3 FX), Quick Method remittance, cash-basis reporting.
- **Reconciliations proven by pgTAP:** A/R = open invoice balances; A/P = unpaid bill balances; unapplied receipts and customer credits = their sub-ledgers; GST/HST collected = tax on issued invoices minus credit notes; ITC receivable = ITC on posted expenses; trial balance zero.
- **R10 mileage allowance** is built (source `mileage_reimbursement`, D-99): Dr `vehicle_allowance`, Cr `shareholder_loan:<id>`; no ITC; personal vehicles of a shareholder only (employee recipients are not built).
