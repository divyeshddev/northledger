# NorthLedger — Status

## Hand-off to the owner (2026-11-29, builder thread, phases 6 to 10 at $0)

Nothing has cost money since the repo was made public. CI runs on pull requests and pushes to `main` only. **Nothing here has run against a hosted project, on a phone, or past a CPA, a lawyer or an outside security reviewer.** pgTAP, integration and e2e run only in CI on a local Supabase stack.

### What is built and what is not, by phase

| Phase | Built (merged, CI green) | Not built or not verified |
|---|---|---|
| 6 Reporting | Dashboard; trial balance, P&L, balance sheet, general ledger, A/R aging, monthly P&L, GIFI summary; audited CSV | Income by client, contract, year; expenses by category, supplier, receipt status; compensation, loan, vehicle, GST/HST-by-period and asset-register reports; cash-basis P&L (needs a CPA) |
| 7 SaaS | Plan and entitlements; Stripe gateway and webhooks in **test mode**; owner Billing page; tasks and scheduler; data export; CSV client import; support access and platform admin (tenant list, job runs and failures); close workspace; workspace deletion workflow; hourly lapse job | Live Stripe; email delivery (stub only, no provider); in-app notification preferences; importers other than clients; break-glass access (OQ-11) |
| 8 PWA and API | Installable PWA, offline shell; OpenAPI (generated, typed client); idempotency keys; incremental sync; device tokens; API-only journey test | PWA not tried on a real phone |
| 9 Expo app | Sign-in, biometric unlock, corporation switcher, receipt capture, expense drafts, time entry, encrypted offline queue; delete tombstones; 16 screen tests; `STORE-POLICIES.md` | **Never run on a device or simulator**; store policies are **unverified** (built from search results, not the official pages); no store accounts or submissions |
| 10 Launch prep | Runbook, incident response, support process, ASVS L1 self-review, CPA and legal checklists, beta plan, draft launch readiness report, Lighthouse in CI (passes), Dependabot | Backup restore never done; hosted verification never done; beta not started; the documents are drafts that nobody outside the build has read |

### Owner stop gates, in order

Order is the order they unlock. Each is marked **$0** (free, no card) or **Paid** (needs Divyesh's explicit permission under the zero-spend rule). Claude does the build and test work behind each gate once it is open.

| # | Gate | Cost | Notes |
|---|---|---|---|
| 1 | Real-device run of the Expo app and the PWA (iOS and Android, Expo Go or a dev build) | $0 | Divyesh runs it and reports defects. Nothing in `apps/mobile` has been seen on a screen |
| 2 | Read `docs/mobile/STORE-POLICIES.md` against the official Apple and Google pages and correct it | $0 | Claude can do it if the pages are reachable; a person must confirm before any submission |
| 3 | Stripe **test** account and test keys, so billing can be tried end to end | $0 | Test mode only. No live mode, no real card |
| 4 | Decide who engages a CPA: OQ-30 (ten groups), six-year retention, Quick Method (estimate stays OFF until signed), GST/HST period rule, payroll and dividend treatment | Paid | `docs/financial-model/CPA-REVIEW-CHECKLIST.md` |
| 5 | Engage a lawyer: Terms and Privacy (drafts), retention and deletion wording, breach notification, break-glass for a locked-out Owner (OQ-11), CASL | Paid | `docs/legal/LEGAL-REVIEW-CHECKLIST.md` |
| 6 | Email provider account (Resend, US, disclosed exception OQ-5) and error monitoring (Sentry, OQ-4) | $0 to start, may become paid | Free tiers exist; confirm limits before creating. Claude wires them in once keys exist |
| 7 | Production **and staging** Supabase project, Canada region, on a plan with documented backups | Paid (Free plan backups are not documented, OQ-1) | Real customer data must not go on a plan without backups. A free staging project is possible for tests only |
| 8 | **Backup restore test** on staging, recorded in the runbook | $0 once gate 7 exists (PITR add-on may be paid) | Never done. Until done, every report says "restore not verified" |
| 9 | Run pgTAP and integration against hosted staging; verify hosted Auth settings (password length, email confirmation, MFA, JWT keys) | $0 | Claude does the run after gate 7 |
| 10 | Vercel project, domain, DNS, email sending domain (SPF, DKIM) | Paid (domain; Vercel plan to be checked) | Owner creates; Claude configures |
| 11 | Apple Developer and Google Play accounts; store submissions | Paid | Needs gate 2 and gate 1 first |
| 12 | Stripe live mode: products, prices, tax on our own fee, refund policy | Paid / real money | Only after gates 4 and 5 |
| 13 | First production deployment approval (CLAUDE.md stop gate 3), then beta with real data | Paid (follows from 7 and 10) | `docs/implementation/BETA-PLAN.md` entry conditions apply |
| 14 | Optional: outside penetration test, uptime or alerting service | Paid | Not required for a closed beta |

### Open follow-ups that need no money
- minimatch advisory (moderate, Expo build tooling) from `pnpm audit`; a pnpm override needs a check that the mobile build still works.
- In-app notification preferences were not built; email delivery waits on gate 6.
- Per-IP and Data API rate limits, wider audit coverage (SECURITY-LIMITATIONS 10, 11, 18).
- Retention wording on the close-workspace screen needs owner or counsel review (gates 4 and 5).

The sections below are the per-phase history, newest first.

## Workspace deletion workflow (branch `phase-7-deletion`, builder thread, 2026-11-28)

Built: request (Owner, aal2, typed name, export prompt) with a 30-day grace, cancel, sealing with the six-year retention date, the daily pg_cron state job, the destructive `workflow.erase_workspace` (trigger exemption flag, no `session_replication_role`; migration 20261220100100), the server-side erasure runner (Stripe cancel, file purge, then rows), the API (`/workspaces/{id}/deletion` GET/POST/DELETE, `/internal/erasure`), the Owner screen `/settings/delete-workspace`, pgTAP `117-workspace-deletion`, unit tests for the runner. Decisions D-150 to D-153.
**Not verified locally** (no database in the builder environment): all SQL, pgTAP and the generated `database.types.ts` (hand-edited, `Args: never` for the two no-argument functions) are checked only by CI. **Open for CEO/CPA:** the six-year rule and what a sealed workspace's members may still see. **Not built:** user-level account deletion (person with no workspace), a scheduler entry for `/internal/erasure` (needs `CRON_SECRET` and a Vercel cron or equivalent), email to the owner at grace end.

## Phase 7 — SaaS commercial features: STARTED, first slice only (branch `phase-7-saas`, cut from `main` after Phase 6 merged as 6d77e1a)

**Updated:** 2026-11-18. Built: the central plan and entitlement module (`packages/domain/src/billing`, 15 unit tests, typecheck clean; `canWrite` fails closed, overrides are sanitised, counts are validated, storage and seat checks added after the Opus review). It is **not called by any API or screen yet**. Also built: the design and owner checklist in `docs/billing/BILLING.md`. **No Stripe account, key or code exists; nothing has touched Stripe.** Limits are provisional placeholders and no price is defined. Not built: Checkout and portal, webhooks and sync, tasks and reminders, the scheduler, email, CSV import, workspace export and deletion, the platform admin area, support access, marketing pages. Opus 5.5 reviewed the slice and required changes, made in two follow-up commits; the billing state machine still needs an Opus review before it is built. Owner decision recorded: the accountant role is the free seat, bookkeepers count (a possible reading that bookkeepers are free too is noted in `docs/billing/BILLING.md`). Still open: the grace period. Draft PR 8 is open; CI is green on d85d791.

## Phase 7 slice 2 — billing sync (branch `phase-7-billing`, stacked on `phase-7-saas`)
**Updated:** 2026-11-28. Built: Stripe gateway behind an interface, webhook with signature check and claim/fetch/complete sync, owner checkout and portal routes, `assertEntitlement` wired into corporation, invitation and document-upload creation, owner Billing screen, migration `20261201100000` and pgTAP 115-billing, 21 unit tests (real signature verification, replay, out-of-order, forged, fetch failure, mismatch, plan limits). **Local evidence:** typecheck, lint, prettier and unit tests. **Not run anywhere yet:** pgTAP and handler integration (CI only, no Docker here), the e2e axe pass on `/settings/billing`, any call to Stripe, even in test mode. `database.types.ts` was edited by hand for `subscriptions` and must pass `check:db-types` in CI. **No handler integration test exists yet for the checkout and portal routes or an API-level entitlement-bypass test** (the decision logic is unit-tested). Owner must supply test keys and prices before any Stripe call (BILLING.md). Not built in Phase 7: scheduler job for the grace period, CSV import, workspace export and deletion, admin area and support access, marketing pages, Playwright trial-to-paid flow.

## Phase 6, slice 3 — revenue and expenses by month (branch `phase-6-monthly`)
**Updated:** 2026-11-18. Added `workflow.report_monthly_pl` (migration `20261121100000`, one ledger query, `report.read` re-checked in SQL, closing and reopen-reversal entries excluded), `buildMonthlyProfitAndLoss` (domain), the `monthly-pl` report on the API (JSON and audited CSV) and a **By month** tab. Tests: domain unit test (18 in the reporting file), pgTAP 115 (months, totals tie to the P&L, roles, tenants, bad windows). Local: domain tests, lint, typecheck. CI (database, e2e, verify) passed on the first commit (runs 44211511702 and 44211519079). The first review-fix commit failed pgTAP 115 on a mistake in my new net-income check (fixed); the pull-request run on f1ba57d (44215464445) is green in all three jobs, and its push-triggered database job hit a runner port clash; its rerun finished cancelled, so that commit's CI result is the pull-request run. CI is green on c6fd066 (pull-request run 44217323480 and push run 44217321318). **The screen has not been opened in a browser.** Opus 5.5 reviewed it and required more tests (expense sign, debits to revenue, close and reopen exclusion in the monthly report, Accountant and out-of-scope roles): added in the follow-up commit. Partial first and last months are possible when the window is not on month boundaries (stated on the screen); the By month tab is not covered by the e2e axe pass yet. Months with no activity are not listed. Still unbuilt in Phase 6: the year-end package, PDF pack, receipt index, income by client and contract, expenses by category and supplier, compensation, shareholder loan statement, vehicle and mileage, GST/HST by period and capital asset reports, cash basis, charts.

## Phase 6 — reporting and dashboard: FIRST SLICE BUILT, not complete (see Not built)

**Updated:** 2026-11-17 (slice 2) · **Branch:** `phase-6-reporting`, cut from `main` after Phase 5 was merged (PR 6). **CI:** green on commit `dd073dc` (Actions runs 44027583754 and 44027587186: verify, database, e2e). **No container runtime ran on the machine that built this slice:** pgTAP (113, 114), the handler integration tests and the e2e axe pass were run only in CI, where they pass on the latest commit (see the pull request for the run). The first CI run found three test or layout defects, now fixed. Local evidence: format, typecheck, lint, unit tests (16 reporting tests in the domain package) and the production build pass.

### What exists
- **One reporting module** (`packages/domain/src/reporting`): `buildTrialBalance`, `buildProfitAndLoss`, `buildBalanceSheet`, `buildAging`, `buildDashboard`, `reportToCsv`. They take account rows from one SQL read and nothing else; the dashboard calls the same builders as the reports, and the screens only format what they receive.
- **SQL** (migration `20261120100000`): `workflow.report_balances` (one query: opening, movement, profit-and-loss movement with closing entries excluded, closing, per account), `workflow.report_general_ledger` (lines with source, capped at 2,000 and says so), `workflow.log_report_export` (audit record, needs `export.create`). All read-only, actor re-verified in SQL (`report.read`).
- **API:** `GET /api/v1/corporations/{id}/reports/{dashboard|trial-balance|profit-and-loss|balance-sheet|general-ledger|ar-aging}?from&to[&accountId][&format=csv]`. CSV carries corporation, period, basis, currency, generation time and notes; spreadsheet-formula text is neutralised; every CSV is audited after the report is built and before the file is sent.
- **Screens:** `/reports` (fiscal-year and date selectors, five reports, Download CSV for roles with `export.create`) and a real dashboard (revenue, expenses, net income, bank balances per the books, receivables and overdue, shareholder loan, deterministic insights: overdue invoices, shareholder owes the corporation, books out of balance). An empty corporation shows an empty state, no sample numbers.
- **Tests added:** domain (scripted dataset with known answers: trial balance, P&L, balance sheet, equity movement, closed year, aging boundaries, dashboard equals reports, CSV); pgTAP 114 (profit-and-loss movement unchanged by close, reopen and re-close); pgTAP 113 (balances tie, windows, GL drill-down, role and tenant checks, audited export); handler integration `reports.integration.test.ts` (consistency across reports and dashboard, roles, tenants, validation, CSV and audit).

### Not built, stated plainly
Income by client, contract, month and year; expenses by category, supplier, month, receipt status and tax treatment; compensation report; shareholder loan, vehicle and mileage, GST/HST-by-period and capital asset register reports (their data screens exist elsewhere); cash basis (gated on CPA validation, D-34); charts; period-over-period comparison; unbilled time and contracts-near-expiry and upcoming-filings insights; **the year-end accountant package, the PDF pack and the receipt index** (the GIFI summary report now exists, as a worksheet); a realistic-volume performance test and any new indexes or materialised summaries (only the existing `journal_lines_account_date_idx` is used); aging **as of a past date** (it uses today's invoice balances and says so). Net-income-versus-retained-earnings is tested on the scripted dataset and in the handler test, not on a multi-year volume.

### Slice 2 (2026-11-17, on the same branch): GIFI summary
Added `buildGifiSummary` (domain), the `gifi-summary` report on the API (JSON and audited CSV), and a **GIFI summary** tab on the Reports screen. It groups accounts by GIFI code (balance-sheet accounts on closing balances, income accounts on the window's movement, closing entries excluded) and lists accounts with a balance but no GIFI code separately instead of folding them in. Verified locally: domain unit tests (17), validation tests, lint, web typecheck. Not yet run: the e2e axe pass and handler tests over the new tab (CI). **The screen has not been opened in a browser.** Still not built: everything else in "Not built" below, including the year-end package, PDF pack and receipt index.

### Known defects and unverified
- **Fable reviewed this slice** (Review 23 in `FABLE-REVIEWS.md`, a read-only review of the diff; nothing was run by the reviewer). Two blockers were found and fixed: the profit-and-loss figure double-counted a reopened year (now excluded by source, pgTAP 114 covers close, reopen and re-close), and a general-ledger CSV could silently drop lines past 2,000 (the export is now refused with a message). Also fixed: the dashboard period label, and a shareholder owing the corporation no longer hidden by another in credit; a refused export no longer leaves an audit record.
- **Still open from that review (not fixed in this slice):** "today" for aging and the dashboard is the server's UTC date, not the corporation's timezone (CLAUDE.md §7); receivables come from the invoice view, not reconciled to the AR account; the open-invoice read is capped by the API row limit (1,000) with no truncation flag; the export audit row does not record the account id; the report screens use raw selects and date inputs rather than the shared components, with no touch-target sizing; section headers use `colSpan` header cells inside `tbody`; some dashboard text prints unformatted amounts; a failed CSV download is not shown as an error, so the general-ledger refusal message never reaches the user (the button should be hidden when the ledger is truncated); the dashboard shareholder-loan card still shows the netted total while the alert is per shareholder; the AR aging CSV and dashboard receivables silently drop open invoices past 1,000 rows; the report body does not state its period; opening-balance entries on revenue or expense accounts inside a window are untested; timezone-boundary, truncated-ledger and CSV-injection handler tests are missing.
- The new screens were **not opened in a browser** (no local stack): layout at phone width, light and dark, and the charts-free dashboard cards are untested by eye.
- The balance sheet shows "earnings of years not yet closed" as one line; the retained-earnings account is not split into prior years.
- No CPA has validated any report; all are recordkeeping outputs.

### Next step
Owner: review the first slice, then decide the order for the rest (year-end package and PDF pack first is recommended). Do not treat Phase 6 as complete.

---

## Update 2026-11-16 — Phase 5 accepted; Phase 6 started

**The owner accepted Phase 5 as a partial phase on 2026-11-16** (stated in the project thread; see D-117). The branch is merged to `main` through a pull request once CI is green on its final commit. **OQ-30 (CPA review) is still open and the Quick Method rates are still unvalidated: the estimate stays off (D-116).** Fixed since the hand-off below: the Quick Method table now fits a 375px phone (headers wrap, tighter padding); this was checked by typecheck and lint and the CI e2e (axe, both themes, phone and desktop), **not yet opened by eye in a browser**. A history of phases 1 to 5 is in `PHASE-HISTORY.md`. Phase 6 (reporting) is started on its own branch from `main`.

## Phase 5 — compensation and tax tracking: BUILT, not CPA-validated, not complete (see Not built)

**Updated:** 2026-11-15 · **Branch:** `phase-5-compensation-tax`, cut from `phase-4-invoicing` (`b13e029`). **It sits on the unmerged 2b, 3 and 4 branches. Nothing was merged and no pull request was opened.** · **Stop gate 4 respected:** no Supabase cloud project, Vercel project, domain or paid resource was created; nothing ran against a hosted project. · **CI (before the flag commit):** GitHub Actions run 43738879179 on `0d99a55`: `database`, `verify` and `e2e` all success. (An earlier run, 43737620375, failed `database` on one integration test that expected the Quick Method limit advisory for a regular-method corporation; the rule changed in Review 21 and the test was corrected; the runs between were cancelled by later pushes.) The flag commit has its own CI run, see the hand-off.

### What exists
- **Payroll recordkeeping** (`/payroll`, `/payroll/runs/[id]`): employees and dated payroll profiles (no SIN), runs of **hand-entered** amounts (draft, reviewed by the Accountant, approved, paid by bank or by credit to a shareholder loan, reversed), warnings that never change an amount (only a net pay that does not equal gross less deductions blocks approval, because the entry would not balance), remittances owed per window with due dates (only when a remitter type is set), recorded remittances, year-to-date, EI eligibility as a reviewable field (nothing assumed, an Accountant review screen). Link to the CRA calculator; **no calculator exists**.
- **Dividends** (`/dividends`): declare, pay by bank or credit the shareholder loan, cancel, T5 status, resolution document. A dividend entry can never touch an expense account (verifier, pgTAP, e2e); no gross-up, credit or personal tax; no comparison with salary.
- **GST/HST** (`/gst-hst`, `/gst-hst/[period]`): versioned effective-dated reference data (rates, Quick Method columns and rates, thresholds), reporting periods generated from the registration (SQL, one implementation), every tax-coded ledger line stamped with the period it is reported in, a worksheet with drill-down to the source transactions, the Quick Method estimate, filing (final: posts R13, locks the months of the period), payments and refunds, small-supplier and Quick limit advisories. After filing the stored snapshot leads.
- **Periods and year end** (`/year-end`): lock and unlock months by role with reasons and history (the workflows existed since 2b; routes and screen are new), a year-end checklist that states what it cannot know, advisories (personal services business, shareholder owes the corporation) worded as "worth discussing with your accountant".
- **Transparency:** every estimate shows jurisdiction, tax year, rule versions (identity, effective date, verification status), calculation date, assumptions and "not validated by a CPA". `CALCULATION-BOUNDARIES.md` §7 lists every calculation with source, verification status and CPA validation (none).
- **API:** 30 new handlers under `/api/v1/corporations/[corporationId]/…` (employees, payroll-runs, payroll-remittances, payroll-ytd, payroll-reference, dividends, gst-hst/*, fiscal-periods, year-end, advisories). **Database:** migrations `20261119100000` to `…100400` (reference data; GST/HST periods, attribution trigger, filing and payment workflows; payroll and dividends; year-end checklist and lock views; lookup views). Design: DECISIONS D-104 to D-113, FABLE-REVIEWS 20 to 22, RLS-POLICIES §11, LEDGER-LIMITATIONS 30 to 36, ACCOUNTING-MODEL "Phase 5 as built".

### Evidence (run on 2026-11-15, local stack, after a fresh `supabase db reset`, on the final code)
| Check | Result |
|---|---|
| `supabase db reset` then `supabase test db` | 23 files, **1337 assertions pass** (was 1077): new `110-gst-hst` (periods for monthly, quarterly, annual, a March year end, a leap year, a mid-period registration; attribution; filing; locking; late correction; Quick Method; nil and refund returns; payments; roles; tenants), `111-payroll-dividends`, `112-year-end`; catalog allowlists extended |
| `pnpm verify` | format, typecheck, lint, unit (domain 180, validation 23, web 20, design-tokens 55, api-client 2) and build pass |
| `pnpm check:db-types`, `pnpm check:bundle` | match; no secret key material in 68 client files |
| `pnpm test:integration` | **68 HTTP tests and 92 handler tests pass** (new `compensation.integration.test.ts`: 17 tests covering every new resource's roles, validation and tenant isolation, the Quick Method estimate and filing, a parallel attribution race, and three parallel requests with one request id) |
| `pnpm test:e2e --grep-invert screenshot` (the CI form) | **100 pass**: includes `compensation-flow` (a salary run and a dividend recorded separately and kept apart; a GST/HST period worked out, recorded as filed and locked; the Quick Method estimate not pre-filled and the recorded figure leading) with axe in light and dark at phone and desktop width on the new pages |
| Reconciliations (pgTAP) | CRA payroll liabilities (2410 + 2420) = approved deductions and employer amounts less remittances; GST/HST collected, credits and payable after filing and payments; unapplied and trial balance zero after every flow; a dividend leaves every expense account and every payroll account unchanged |
| Race test (handler level, real parallel requests) | six late corrections issued while the next period is filed: the filed return never moves (three consecutive runs) |

### Fable (Reviews 20 to 22)
Review 20 was a **design consult** before the schema; Review 20b reviewed the GST/HST model and worksheet logic **before the UI** (eight items fixed, one unresolved wording ambiguity); Review 21 audited **where tax figures are shown** from the screen code (nine items fixed; the Phase 4 screens were **not** audited); Review 22 is the completion consult (two defects found and fixed: period guards that watched `status` and would have stranded open items after a lock, and a profile dialog that could prefill from the previous employee). None of them re-read the final files; each is a consult on the transcript. See FABLE-REVIEWS for each finding and resolution.

### Not built, stated plainly
Any payroll calculation; T4, T4A, ROE and T5 slips; instalment amounts; corporate tax; PST and QST; amended returns; the GST34 line-number mapping; the 100% method and bad-debt ITC adjustments; R7b employee-paid expenses and employee mileage (the employees table now exists: follow-ups); the cash-basis report; bank reconciliation (the checklist says "not available"); foreign currency (D-103); year close from the screen (the workflow exists); email or push reminders of due dates. Accelerated 2 remitters get no due dates. Remittance windows match what a person records by the window shown.

### Quick Method flag (owner decision, built)
`ref.feature_flags.quick_method_estimate` is **off**: a Quick Method period shows revenue, tax collected and the remittance you enter; nothing is estimated until a CPA validation date is recorded and a migration switches it on (D-116).

### Known defects and unverified
- The Quick Method rates and the other Phase 5 rules are `model_extracted` (read through a fetch helper that returned 39,867 of 70,697 characters of RC4058; the page date was not confirmed). **The Quick Method estimate is off by default (D-116); before it is switched on a person must re-read the live page and a CPA must sign off** (CALCULATION-BOUNDARIES §1, §7).
- The wording of the Quick Method field ("before credits on capital purchases") is ambiguous (Review 20b item 7).
- I looked at **one screenshot by eye** (the filed Quick Method worksheet, phone width, light). It showed a stale app banner claiming payroll and tax returns were not built (**fixed**) and the Quick Method table clipping its Rate and Remittance columns at phone width (it scrolls sideways; **not fixed**). Every other screen was checked only by Playwright assertions and axe in both themes at phone and desktop width, and none was opened in the browser pane. Treat the visual design as unreviewed.
- The screen reader was not used. Hosted Supabase unverified (stop gate 4).
- A partial first GST/HST period after a frequency change across a mid-year registration is untested.
- `payroll.review` users can review EI but not edit a profile (by design: the matrix gives them no write).
- The Phase 4 screens show tax amounts and rates and were not part of the display audit.

### CPA list (what a CPA must review before launch)
OPEN-QUESTIONS **OQ-30** lists ten groups. In short: the Quick Method (rates, 1% credit and its rounding, eligibility, the meaning of the remittance, the retained difference as income); the GST/HST period rule and due dates; R13 net tax and what to do when the filed return differs; late corrections; payroll treatment (accrued liabilities for other deductions and benefits, entry date, loan credit, remitter windows, EI review for shareholders); dividend mechanics (eligible designation, retained-earnings sufficiency, cancellation); the personal services business facts; the year-end checklist; the shareholder loan wording; and the missing R7b.

### Disclosure: changes to earlier artefacts
See D-113: a trigger and a foreign key on `ledger.journal_lines`, `private.read_gate`, three helper grants, two ledger views, `taxContext` now uses `pickRate`, catalog allowlists, the e2e navigation test, `routes.ts`, four more protected path prefixes in `proxy.ts`. **No earlier migration was edited.**

### Side effects on this machine
`pnpm install` in this worktree. A direct `curl` of canada.ca from the shell was refused by the permission system and not worked around; the Quick Method page was read through the web-fetch helper instead. The local stack was reset many times. No cloud resource, no domain, no new global tool.

### Next step
Owner: read OQ-30 and the CPA list, accept Phase 5 as a partial phase or ask for more, and decide whether R7b and employee mileage come next. Phase 5 is not merged. **Do not start Phase 6 before that.**

---

## Phase 4 — BUILT (partial: see Not built) (invoices, payments, expenses, shareholder loan), not complete

**Updated:** 2026-11-15 · **Branch:** `phase-4-invoicing`, cut from `phase-3-core-business` (`0e1c9e4`). **It sits on top of the unmerged Phase 3 and Phase 2b branches (both owner-accepted, neither merged to `main`). Nothing was merged and no pull request was opened.** · **CI:** run 43709256074 on `9db6a65` was green; the receivable-exits work is green on commit `4c8f3f8` (GitHub Actions: `verify`, `database`, `e2e` all success; e2e 89 passed).

**D-85 resolved (owner, 2026-11-15): posting lines are now built in TypeScript** (`packages/domain/src/accounting/rules.ts`, 9 builders with golden tests, used by the API; the workflows take `p_lines` and the verifiers re-check). The pgTAP files use SQL mirror helpers (`tests.l_*`) because pgTAP cannot run TypeScript.

### Built and verified
- **GIFI (D-102, owner approved installing poppler):** all 29 codes in `ref.gifi_codes` were found in the official PDF RC4088(E) Rev.23 (created 2023-08-10) with matching descriptions and are now `verified`; 14 system accounts and 21 default-category accounts get a suggested code on creation from `ref.gifi_account_defaults` (migration `20261118100300`, pgTAP 105); ambiguous accounts (share capital, bad debts, loans, payroll contributions, and others) stay unmapped; the code CHOICE per account is a suggestion for the accountant (OQ-29). Existing corporations are not back-filled. `083-ledger-calendar` assertion "no GIFI seeded" was changed to "only codes from the verified defaults".
- **Added after the owner said "build the postponed items now" (D-101):** payment void (reverses the receipt and every later allocation; refused after a refund), invoice write-off (R5: Dr bad debts, Cr receivable; always review-required; **no GST/HST adjustment computed**; an invoice with a write-off cannot be voided, and a credit note on it cannot exceed what is still owed), refund of unapplied receipts and unapplied credit notes (capped at the unapplied amount under a row lock). Screens: **Receipts** (void, refund, refund history), **Credit notes** (list, refund), **Write off** on the invoice. Migrations `20261118100000`, `20261118100100`, `20261118100200`. The Receipts screen now has a Write-offs section with "Mark reviewed" (Accountant only; exercised through the API tests, not through the browser because the e2e user is the owner) and an **Apply** button that applies an unapplied receipt to an open invoice of the same client (browser-tested). Evidence on a fresh `supabase db reset`, final code: pgTAP 20 files, **1077 assertions** (after GIFI) (new file 104: replay, locked month, roles, cross-tenant, reconciliations after each flow including a non-zero credit-note refund); `pnpm test:integration` 68 HTTP + 74 handler tests; `pnpm verify`, `check:db-types`, `check:bundle` pass; e2e CI form (`--grep-invert screenshot`) **89 pass**. Viewed by eye: the Receipts page (desktop, light) only; Credit notes and the write-off dialog were checked by axe in light and dark at phone width but not looked at. Fable did **not** review the code (design consult only, FABLE-REVIEWS 19).
- **Added after the owner said "postpone the rest, go ahead" (D-100):** an Accounting setup page (chart of accounts, expense categories, numbering format), an Adjusting entry page (manual balanced journal, Owner and Accountant), a "Post to the books" button on the opening-balance screen (settings page only), and bulk categorization of DRAFT expenses (same meal treatment only, confirmation step, skipped ones reported). Not reviewed by Fable (advisor overloaded; FABLE-REVIEWS 18).
- **Added after the owner asked to build the remainder (D-99):** vehicles, the mileage log with odometer validation, per-kilometre reimbursement of a personal vehicle (tiered by calendar-year km, credited to the shareholder loan, warning when actual expenses exist), annual mileage summary, recurring invoice drafts from contracts (drafts only, one per period), a Mileage page and a "Create recurring drafts" button. Not reviewed by Fable.
- **Ledger rules on 2b:** workflow functions for invoice issue, void, credit note issue and application, payment receipt and later allocation, expense post, void and review, unpaid-bill payment, other income, transfers, shareholder-loan quick actions (put in, took out, personal spend), opening-balance posting and free-form adjustments, each with a registered control-total verifier; per-record ledger accounts (`bank:`, `card:`, `shareholder_loan:`) created in the first posting transaction; chart account create and update; customisable expense categories (40 defaults); numbering per corporation (gapless, concurrency-tested); effective-dated rate tables.
- **Invoicing:** drafts with lines and server-side tax (domain `computeDocument`), "add unbilled time" (link table, concurrency-tested), issue with a frozen snapshot, mark sent, PDF from the snapshot, duplicate, partial and full payments with overpayments held as unapplied receipts, credit notes (applied or held as customer credit), void with a reversing entry.
- **Expenses:** business-use split and restricted input tax credits (domain `splitExpense`, re-checked in SQL), paid by bank or card, personally by a shareholder, or unpaid (A/P with partial payments), capital purchases into the register, meals flagged for review, receipts as links to documents (API only).
- **Shareholder loan:** running statement from the ledger, owes-the-corporation warning labelled for accountant review.
- **API:** about 40 handlers under `/api/v1/corporations/[corporationId]/…` (invoices, credit notes, payments, expenses, categories, accounts, shareholder loan, transfers, other income, opening-balance posting, adjustments, tax rates, numbering). **Screens:** Invoices (list, draft editor, issued view with payment, credit note, void, PDF), Expenses, Shareholder loan; three new menu items.

### Evidence (run on 2026-11-15, local stack, after a fresh `supabase db reset`, on the final code)
| Check | Result |
|---|---|
| `pnpm exec supabase db reset` then `pnpm test:db` | 18 files, **1001 assertions pass on a fresh reset (re-run for the last round)**; also passes on the database as the integration and e2e runs leave it (no reset) |
| `pnpm verify` | format, typecheck, lint, unit (domain 116 incl. 12 new accounting tests, validation 23, web 20) and build pass |
| `pnpm check:db-types`, `pnpm check:bundle` | match; no secret key material in 58 client files |
| `pnpm test:integration` | 68 HTTP tests and **71 handler tests** (23 new, including concurrency: 8 invoices issued at once get 8 consecutive numbers; one time entry cannot reach two drafts; 3 first postings choose different account numbers) pass |
| `pnpm test:e2e --grep-invert screenshot` (the CI form) | **88 pass**, including `finance-flow` (now also: add an account, then post an adjusting entry that uses it) (time to invoice to PDF to partial payment; personal expense to loan statement) and axe on the new pages in both themes at phone width |
| Reconciliations (pgTAP) | A/R = open invoice balances; A/P = unpaid bill balances; unapplied receipts and customer credits = sub-ledgers; GST/HST collected = invoices minus credit notes; ITC receivable = posted ITC; trial balance zero |
| Eyes | I opened the mobile draft editor in dark and then in light after the fix (it was clipped; fixed; a stale banner claiming invoices were not built was also fixed), and opened the issued PDF in Chromium's viewer. A first version of several review fixes (issue-date field, payment allocation of 0, tax notice, input widths) had not actually been applied: the CI lint warning and my own check found it, and they were applied and re-run. I did **not** view the light-mode, desktop or other new-page screenshots individually; axe passes on them |

Bugs found by the tests and by Fable and fixed: unregistered corporations could not post an expense with tax, or add unbilled time; credit notes looked up tax at their own date; a Quick Method expense could never post; UTC dates; payment dialog allocated when told not to; transfers gated by the wrong capability; null-blind verifier counts; unfiltered pgTAP counts.

### Not built (stated plainly; D-98, D-100)
**Still not built, with the reason (D-100, D-101):** foreign-currency documents and realized FX (**owner decision 2026-11-15: postponed indefinitely, not needed now**); the cash-basis report (ships only after CPA validation, spec Part 33); `gst_hst_period_id` (belongs with GST/HST filing R13: no periods table); employee-paid expenses (R7b) and mileage for employees (no employees table until Phase 5); bank reconciliation (not in the Phase 4 prompt). Also not built: reversal of a write-off. The reading list in the task was **not all read** (Reviews 2, 4, 13, 14, RLS-POLICIES §9, OQ-27, OQ-28), and the build did not follow the prompt's order (expenses and loans were built before group 1 was finished).

### Disclosure: changes to earlier artefacts
`private.stamp_actor` and `private.audit_row` were replaced (a workflow write is attributed to the announced actor); `010-catalog` allowlists extended; (D-101) `payments` gained void columns, the views `invoice_balances`, `payment_unapplied`, `credit_note_unapplied`, `invoice_overview` and function `private.invoice_balance` were replaced, `verify_payment`, `verify_payment_allocation` and `workflow.void_invoice` were replaced, the payments freeze trigger was swapped for one that allows the void columns once, two `posting_sources` rows added and two allowed kinds widened; `080-ledger-isolation`, `083-ledger-calendar` and `ledger-concurrency.test.ts` now count system accounts only; `090-business` deletes only its own corporations' opening rows; `keyboard.spec.ts` lists the new menu items; `nl_workflow` gained read policies and a few column grants on Phase 3 tables; `suppliers` gained two columns; the app banner text changed; `apps/web` gained no dependency. Migrations 1 to 15 were not edited.

### Unverified
Every rate, meal limit, mileage rate and GIFI code is `model_extracted` (read from canada.ca through a summarising tool, not by a person, not from the RC4088 PDF) and shown as an estimate. The PDF layout was seen in Chromium only. Nothing ran against a hosted Supabase project (stop gate 4; D-82). The new pages were not used with a screen reader.

### CPA list (accounting treatments to confirm, OQ-29)
Credit-note tax at the original invoice date; place of supply as the client's province; meals 50% (ITC and the review flag); Quick Method: no ITC on operating expenses; personal-share treatments and the business-share-only credit for shareholder-paid expenses; opening GST/HST receivable to `itc_receivable` and opening receivables without invoices; overpayments as unapplied receipts and customer credits; void rules; capital purchases to the register without CCA.

### Next step
Owner: read OQ-29, then accept Phase 4 as a partial phase (the postponed items above are D-100) or ask for more. Phase 4 is not merged: it sits on the unmerged 2b and 3 branches. Do not start Phase 5 before that.

---

## (Previous) Phase 3 status

**Phase 1 accepted by the owner on 2026-11-14** and merged to `main` (PR #1, `9c7b45e`). **Phase 2a accepted by the owner on 2026-11-14** (gate 2 passed). The owner then answered every decision one by one (D-63): keep one role per member; team management all-corporation only; MFA gate = already-enrolled authenticator (built as a 24-hour factor-age rule, D-62, ninth migration); keep the conservative Viewer default; keep the storage read policy; the owner will create a staging Supabase project in `ca-central-1`; Google OAuth later with the real domain. **Phase 2a was merged to `main` (PR #2, `c2c6748`).**

**Phase 2b accepted by the owner on 2026-11-14** (gate passed) with one change, applied: an earlier closed fiscal year can be reopened with an explicit flag (default stays closed); the other six confirmations stand. The 2b branch is not yet merged to `main`.

**Last updated:** 2026-11-14 · **Phase:** 3 (Core business management) · **Branch:** `phase-3-core-business`, cut from `phase-2b-ledger-primitives` (`b2b342a`). **Phase 3 sits on top of the Phase 2b branch, which the owner accepted but which is NOT merged to `main`; nothing was merged, no PR was opened.** · **State:** built and verified locally; pushed for CI: **GitHub Actions run 43673533863 on `d327a00` (the final code commit; later commits are docs only): `verify`, `database` and `e2e` all success.** Not started: Phase 4 (invoices, payments, expenses, posting). Stop here for the owner's review.

## Phase 3 — what exists

- **Onboarding and settings:** guided setup at `/setup` (5 steps, progress, skip, resume, a "Guided setup" menu item and a dashboard card for open steps); corporation legal details, business profile, dated GST/HST registration and method history, dated payroll status; shareholders with dated holdings (percentages are an advisory, not a constraint); bank and card accounts (name, type, last four only); the opening-balance **draft** (nothing is posted); a profile step (name, timezone).
- **Business records:** clients with multiple contacts (one main contact kept by the database), search, filter, archive and a tabbed detail page (Overview, Contacts, Contracts, Documents, Activity; no Invoices tab because invoices do not exist); contracts (six types, billing models, recurring settings, renewal reminder date, status moves) with time, documents and activity tabs; time tracking with a weekly grid (per-day cards below 640 px) and an entries list; suppliers; a document library (upload through signed URL and byte check, same-origin preview, download, rename, type, tags, filters, archive, links to clients and contracts).
- **API:** ~46 route handlers under `/api/v1/corporations/[corporationId]/…` plus `PATCH /me`, all behind `withTenant`, validated by `packages/validation/src/business.ts`, rules in `packages/domain/src/business`. NL010 to NL012 are mapped to 409.
- **Database:** migrations `20261116100000`, `…100100`, `…100200` (never edited 1 to 12); `journal_lines.shareholder_id` now has its composite foreign key; the period-guard registry and its catalog check (D-79). Design: DECISIONS D-74 to D-83, FABLE-REVIEWS 13 and 14, RLS-POLICIES §9, LEDGER-LIMITATIONS 21 to 25.

## Phase 3 evidence (run on 2026-11-14, local stack, PostgreSQL 17.11, final commit before the docs)

| Check | Result |
|---|---|
| `pnpm exec supabase db reset` then `pnpm test:db` | 14 files, **851 assertions pass** (613 from 2a/2b, of which the catalog went 36 to 49; `090-business` 225) |
| `pnpm check:db-types`, `pnpm verify` | types match; format, typecheck, lint, unit (domain 104, validation 23, web 20, design-tokens 55, api-client 2) and build pass |
| `pnpm test:integration` | **68 HTTP tests** (unchanged) + **48 handler tests** (21 from 2a, 27 new: every resource's roles and validation, every `[corporationId]` handler against another workspace, a locked-period error) pass |
| `pnpm check:bundle` | no secret key material in 54 client files |
| `pnpm test:e2e` | **242 pass**, and the CI form (`--grep-invert screenshot`) runs **84**, including the register-to-document flow, axe on 17 populated pages in both themes at desktop and mobile width, error states, and the pages as a Viewer and as a Bookkeeper |
| Browser pane | a real PDF previewed under the page CSP in Chromium with no console error; the image preview is an e2e assertion |

Bugs the new tests found in my own work (all fixed): a definer trigger never recognising `nl_workflow`; `FOR UPDATE` needing a privilege the definer lacks; a tag CHECK a comma could fool; a stored-number read losing digits at 17 digits (PostgREST sends JSON numbers); unknown keys silently ignored on create; a `guard_financial_transition()` call with no arguments failing. Fable's completion review (Review 14) found ten more (NL010 as a 500, a dead Cancel button, an ignored filter, axe not running in CI, an unusable mobile timesheet, …), all resolved.

**Screenshots:** the matrix writes about 230 files to `apps/web/test-results/screens/` (git-ignored). **I opened 11 of them** (clients empty, setup empty, time grid desktop, client detail mobile, contracts tablet dark, an open document dialog, setup step 4 mobile, corporation settings dark, dashboard, the mobile timesheet, the mobile contract form) plus two live browser-pane screenshots. The rest were not individually viewed; axe passes on all populated pages. The three-width, both-theme matrix was generated for every new route, so the exit criterion "each screen reviewed at three widths and both themes" is **only partly met by eye**.

## Phase 3 changes to Phase 2 artefacts (disclosure)

`010-catalog.test.sql` extended deliberately (writable columns, function allowlist, new checks); `081-ledger-posting.test.sql` creates a shareholder for its fixtures (the new foreign key); the e2e navigation test lists the new menu items; `GET /corporations/:id` now returns camelCase with the profile fields; the document list and `createDocumentSchema` use the new type list (`statement` became `bank_statement`); the shared `StatusBadge` no longer wraps; the app banner and `proxy.ts` protected prefixes changed; `update_corporation_settings` was replaced (same behaviour plus new keys); `apps/web` gained `pg` and `@types/pg` as devDependencies. The Phase 2 pgTAP, HTTP and e2e security tests otherwise pass unchanged.

## Phase 3 not built, not verified

- **Not built:** invoices, payments, expenses, posting, tax calculation, reports, tasks UI, CSV import, expense-categories step, supplier defaults, `ledger_account_id` on bank accounts and shareholders (Phase 4), `employee_id` on shareholders (Phase 5), personal country and province, timesheet PDF, "also an employee" flag. Contract renewal reminders are stored and computed, not delivered.
- **Unverified:** the migrations rely on `set role nl_definer` and re-grants (D-82), unproven on hosted Supabase; PDF preview was seen in Chromium only; the GST/HST period rule (fiscal quarters, calendar months) is a CPA question and does not cover a year end on the 29th to 31st that is not a month end; nothing was run against a hosted project (stop gate 4); the guided setup was not tried with a screen reader.
- **Owner confirmations needed** (OQ-27, OQ-28): reporting preference meaning; the contract billing-model vocabulary and non-billable rule for non-time contracts; opening-balance line types; who may write what; activity visible to Owner, Admin and Accountant only; the GST/HST period rule.

## Next step (Phase 3)

Owner: read the Phase 3 hand-off, RLS-POLICIES §9, DECISIONS D-74 to D-83 and OQ-27/OQ-28, then accept Phase 3 or list changes. Phase 3 is not merged: it still sits on the unmerged 2b branch. Phase 4 (invoices, payments, expenses and the posting workflows on `private.workflow_gate` and `ledger.post_entry`) starts in a new session after that.

---

## (Previous) Phase 2b status

## Owner decisions in force (carried from Phase 0; still true)

- **Repository:** local git on `main` + private GitHub repo `divyeshddev/northledger`; one branch per phase.
- **OQ-1** Canada region, free plan "wherever possible" (backups/PITR are Pro+ only; production plan decided before launch). **OQ-4/OQ-5** Sentry and Resend in the US (disclosed). **OQ-8** no CPA yet (gated features stay recordkeeping-only). **OQ-12** home hard-drive backup now, NAS later. **OQ-23** no new Accountant powers; every export and key screen carries "you are responsible for your filings; consult a certified CPA; NorthLedger facilitates and does not replace one" (implemented in the marketing footer and About page).
- **OQ-6 / D-7** period locks: unlock and relock; unlocking never un-files a GST/HST return (OQ-24). **OQ-13/OQ-25** Phase 2 is split into **2a (security/tenancy, owner gate)** and **2b (ledger primitives, owner gate)**; `prompts/02` = 2a, `prompts/02b-ledger-primitives.md`, `prompts/04` updated. **OQ-21** postponed: foreign-currency screens, asset-sale postings. **OQ-15** Phase 1 tool installs approved (done: pnpm, Playwright Chromium, Supabase CLI as a devDependency; Expo CLI used through the throwaway spike only). **OQ-26** home-drive backup is on the lawyer-review list.

## What exists now (Phase 2b, added on top of 2a)

- **Ledger** (`supabase/migrations/20261114100900`, `20261115100000`, `20261115100100`; schema `ledger`, not exposed): `accounts`, `fiscal_years`, `fiscal_periods`, `period_lock_events` (trial-balance snapshot per lock), `fiscal_year_closings`, `journal_entries`, `journal_lines`, the `posting_sources` verifier registry, the `trial_balance` view. No API role has any DML; only `nl_workflow` functions write; posted rows are immutable even to the owner role.
- **`ledger.post_entry`**: the single posting function (idempotent with a database-computed payload hash, strict line parsing, registry-decided restricted accounts, reversal mirror on every dimension, verifier hook, balance asserted in-function and by a deferred trigger).
- **Workflows** (`workflow.*`, `service_role` only, actor re-verified in SQL): `lock_period`, `unlock_period`, `relock_period`, `close_fiscal_year`, `reopen_fiscal_year`, `generate_fiscal_year`. New corporations get 38 system accounts and two fiscal years from a trigger.
- **Reusable**: `private.guard_period_locked` (period guard for dated source tables), `private.workflow_gate` (the actor gate every Phase 3+ workflow calls first), `ledger.reversal_lines`.
- Design and limits: ACCOUNTING-MODEL §5.1, `docs/database/LEDGER-LIMITATIONS.md`, DECISIONS D-64 to D-73, FABLE-REVIEWS 10 and 11, `docs/architecture/LEDGER-EXPLAIN.md`.

## Phase 2b evidence (all run on 2026-11-14, local stack, PostgreSQL 17.11)

| Check | Result |
|---|---|
| `pnpm exec supabase db reset` then `pnpm test:db` | 13 files, **613 assertions pass** (337 from 2a, 276 new: catalog 36 total, ledger isolation 58, posting and locks 108, year close 70, calendar 30). Also passes on the database as the integration run leaves it (no reset) |
| `pnpm test:integration` | **68 HTTP tests** (15 in `ledger-concurrency.test.ts`) + 21 API handler tests pass; the concurrency file passed 10 consecutive runs before the last additions (the parallel close/reopen test was added after Review 12 and has run in the full suite once) |
| `pnpm check:db-types`, `pnpm verify` | types match; format, typecheck, lint, unit and build pass |
| `pnpm test:e2e --grep-invert screenshot` (the CI form) | 53 pass after a rebuild with the stack env exported. A first local run failed 28 tests because this worktree has no git-ignored `apps/web/.env.local` and the build had no Supabase URL: environment, not code (the failing ones were exactly the server-login flows) |
| Mutation checks (by hand, not automated) | disabling the balance trigger, the immutability trigger or the line guard, granting INSERT to `authenticated`, and removing the locked-period check from `lock_period_for_posting` each fail the intended assertions. A mutation of the actor gate was inconclusive (it broke unrelated things) |
| Backfill | the migration's backfill loop was run once for real: migrations 1 to 9, one pre-existing corporation (March year end), then migrations 10 to 12: it received 38 accounts, two fiscal years (2026-04-01..2027-03-31, 2027-04-01..2028-03-31) and 24 periods |
| Ledger `EXPLAIN` | 2.4 M lines, Owner of 60 corporations: report-shaped queries 1 to 18 ms with one InitPlan and a leading-column index condition; `post_entry` about 0.4 ms (LEDGER-EXPLAIN.md) |

**Invariants proven (pgTAP, rolled-back transactions):** every posted entry balances and an unbalanced or malformed payload persists nothing; ledger rows cannot be updated, deleted or truncated by any role (owner included) and no role can insert directly; the same key posts once, a different payload under the same key is rejected, a legitimate repeat on its own source row posts; nothing posts into a locked period or closed year (no exception for any entry kind); unlock then post then relock writes lock, unlock and relock events with snapshots; close posts its closing entry through `post_entry` and reopen reverses it; `allow_manual_posting = false` accounts refuse free-form entries and shareholder-loan lines need `shareholder_id`; ledger tables are tenant-isolated for every role (two workspaces, three corporations, scoped members, Viewer, anon, secret key); views are `security_invoker`; the trial balance sums to zero after scripted sequences. **Concurrency (real parallel connections and PostgREST):** 50 parallel posts with one key produce one entry; payload races never create a second entry; 20 post-versus-lock and 10 post-versus-unlock races never land a post in a locked period (the snapshot equals the settled ledger); parallel numbering is gapless including after refused posts; a close racing posts leaves every revenue and expense account of the year at zero; a line cannot be appended to an entry posted by an earlier transaction.

**Fable (Reviews 10 and 11):** design consult before the SQL; code review after the tests had already run (the prompt asked for before: stated honestly in Review 11). Review 11 found four things fixed before this gate: reversals mirrored only account and amount (now every dimension, one `reversal_lines` builder), the period guard silently skipped deletes, the actor gate skipped read-only checks for read capabilities, the benchmark script was unguarded. The completion consult is Review 12 (four blocking items, all fixed: CI push, close/reopen idempotent under concurrency, stale records, in-place spec text). One defect was found by the Node test, not by Fable (the deferred trigger could not run at COMMIT under `service_role`, D-64).

## What exists now (Phase 2a)

- **Database** (`supabase/migrations/`, 8 files): profiles, workspaces, members, corporations, `corporation_members` (effective access), invitations, entitlements, notifications, documents, append-only partitioned audit log, platform staff and support grants (tables plus owner approve/revoke), rate limits, `ref.role_capabilities` seeded from the TypeScript matrix, table classes, the Data API guard pattern, a private `documents` bucket with a tenant-aware read policy. RLS on every table; definer functions owned by the non-bypass role `nl_definer`; default privileges revoked. Deployed truth: `docs/security/RLS-POLICIES.md`.
- **API** (`apps/web/src/app/api/v1`, 19 routes): guards `withPublic/withUser/withWorkspace/withTenant`, tenant resolution (404 for ids that are not yours), role checks, shared Zod schemas, error format, Postgres-backed rate limits, CSRF check for cookie sessions, document upload/finalize/download, audit-log read.
- **Web**: real register, confirm-by-email, login (password, magic link, TOTP step), forgot/reset password, logout, onboarding, app shell with corporation switcher, team page (members, invitations, roles), security page (TOTP enrolment), invitation acceptance, responsibility notice. CSP with per-request nonce and security headers.
- **Permission matrix** in one place: `packages/domain/src/permissions/matrix.ts`.

## Verified (all exit 0 on 2026-11-14, local Supabase stack, PostgreSQL 17.11)

| Check | Result |
|---|---|
| `pnpm verify` (format, typecheck, lint, unit, build) | pass (domain 82, validation 9, web 20, design-tokens 55, api-client 2) |
| `pnpm exec supabase db reset` then `pnpm test:db` (pgTAP) | 9 files, **337 assertions pass** on a fresh database (incl. 14 for the MFA gate) |
| `pnpm check:db-types` | generated types match the schema |
| `pnpm test:integration` | **52 HTTP tests** (Auth, PostgREST, Storage, Realtime, real TOTP, cross-tenant, removed member with a pre-removal token, matrix drift) + **21 API handler tests** pass |
| `pnpm build` + `pnpm check:bundle` | no secret key material in 31 client files; the scan fails on a planted secret (checked) |
| `pnpm test:e2e` | **145 pass** (3 consecutive local runs, and in CI minus screenshots): 7 real sign-in flows (password login, logout and redirect, sign-in audited, password reset by email from Mailpit, magic link, reused link, TOTP enrolment in the UI and TOTP step at login), axe (WCAG 2.2 A/AA) on public, signed-in and onboarding pages in both themes, mobile width, overlays, keyboard, CSP header and no CSP console violations |
| Spikes 1 to 8 | run; results in DECISIONS D-50 to D-57 |
| Browser pane | registered, confirmed by email, onboarded, viewed dashboard, team and security (QR renders under the CSP) at desktop, and mobile light |

Screenshots: 108 in `apps/web/test-results/screens/` (git-ignored). I opened 8 distinct ones in this phase (onboarding mobile, team desktop, app drawer, plus the live pages above); the rest were not individually viewed.

## Not done / not verified

- **Nothing was run against a hosted Supabase project** (stop gate 4): hosted function ownership, `SET true` role grants, exposed schemas, JWT keys and Auth settings are unverified (SECURITY-LIMITATIONS, LEDGER-LIMITATIONS 20).
- **Ledger limits** are in `docs/database/LEDGER-LIMITATIONS.md` (20 items). The ones that matter most: `postgres` can disable triggers (detective test only); dimension columns have no foreign keys yet; no `/api/v1` route reaches the ledger and `NL010`-`NL013` are not in the API error map; only the current and next fiscal year exist and nothing generates more; fiscal years are capped at 53 weeks, a limit recalled and **unverified**; EXPLAIN covers 2.4 M lines, not 10^8.
- No business workflow, screen or free-form `post_adjustment` exists (Phase 3 onward). The example workflow used by the tests lives in test helpers, not in a migration.
- Email delivery of invitations (Phase 7); document download audit; staff support request path; malware scanning; a manual screen-reader pass.
- The mutation checks were run by hand and are not in CI.
- **Untested or unpinned (Fable Review 12):** nothing forces a future dated source table to carry `guard_period_locked` (the Data API guard has a catalog check, the period guard has none: Phase 3 must add one when the first dated table exists); the `nl_workflow` update columns are pinned but its INSERT columns are not; hosted Supabase behaviour is unverified.
- Phase 2a items still open: the staging Supabase project, the 24-hour MFA duration (D-62), Google OAuth at domain time.

## Owner decisions in force (carried from Phase 0; still true)

- **Repository:** local git on `main` + private GitHub repo `divyeshddev/northledger`; one branch per phase.
- **OQ-1** Canada region, free plan "wherever possible" (backups/PITR are Pro+ only; production plan decided before launch). **OQ-4/OQ-5** Sentry and Resend in the US (disclosed). **OQ-8** no CPA yet (gated features stay recordkeeping-only). **OQ-12** home hard-drive backup now, NAS later. **OQ-23** no new Accountant powers; every export and key screen carries "you are responsible for your filings; consult a certified CPA; NorthLedger facilitates and does not replace one" (implemented in the marketing footer and About page).
- **OQ-6 / D-7** period locks: unlock and relock; unlocking never un-files a GST/HST return (OQ-24). **OQ-13/OQ-25** Phase 2 is split into **2a (security/tenancy, owner gate)** and **2b (ledger primitives, owner gate)**; `prompts/02` = 2a, `prompts/02b-ledger-primitives.md`, `prompts/04` updated. **OQ-21** postponed: foreign-currency screens, asset-sale postings. **OQ-15** Phase 1 tool installs approved (done: pnpm, Playwright Chromium, Supabase CLI as a devDependency; Expo CLI used through the throwaway spike only). **OQ-26** home-drive backup is on the lawyer-review list.

## What exists now (Phase 2b, added on top of 2a)

- **Ledger** (`supabase/migrations/20261114100900`, `20261115100000`, `20261115100100`; schema `ledger`, not exposed): `accounts`, `fiscal_years`, `fiscal_periods`, `period_lock_events` (trial-balance snapshot per lock), `fiscal_year_closings`, `journal_entries`, `journal_lines`, the `posting_sources` verifier registry, the `trial_balance` view. No API role has any DML; only `nl_workflow` functions write; posted rows are immutable even to the owner role.
- **`ledger.post_entry`**: the single posting function (idempotent with a database-computed payload hash, strict line parsing, registry-decided restricted accounts, reversal mirror on every dimension, verifier hook, balance asserted in-function and by a deferred trigger).
- **Workflows** (`workflow.*`, `service_role` only, actor re-verified in SQL): `lock_period`, `unlock_period`, `relock_period`, `close_fiscal_year`, `reopen_fiscal_year`, `generate_fiscal_year`. New corporations get 38 system accounts and two fiscal years from a trigger.
- **Reusable**: `private.guard_period_locked` (period guard for dated source tables), `private.workflow_gate` (the actor gate every Phase 3+ workflow calls first), `ledger.reversal_lines`.
- Design and limits: ACCOUNTING-MODEL §5.1, `docs/database/LEDGER-LIMITATIONS.md`, DECISIONS D-64 to D-73, FABLE-REVIEWS 10 and 11, `docs/architecture/LEDGER-EXPLAIN.md`.

## Phase 2b evidence (all run on 2026-11-14, local stack, PostgreSQL 17.11)

| Check | Result |
|---|---|
| `pnpm exec supabase db reset` then `pnpm test:db` | 13 files, **613 assertions pass** (337 from 2a, 276 new: catalog 36 total, ledger isolation 58, posting and locks 108, year close 70, calendar 30). Also passes on the database as the integration run leaves it (no reset) |
| `pnpm test:integration` | **68 HTTP tests** (15 in `ledger-concurrency.test.ts`) + 21 API handler tests pass; the concurrency file passed 10 consecutive runs before the last additions (the parallel close/reopen test was added after Review 12 and has run in the full suite once) |
| `pnpm check:db-types`, `pnpm verify` | types match; format, typecheck, lint, unit and build pass |
| `pnpm test:e2e --grep-invert screenshot` (the CI form) | 53 pass after a rebuild with the stack env exported. A first local run failed 28 tests because this worktree has no git-ignored `apps/web/.env.local` and the build had no Supabase URL: environment, not code (the failing ones were exactly the server-login flows) |
| Mutation checks (by hand, not automated) | disabling the balance trigger, the immutability trigger or the line guard, granting INSERT to `authenticated`, and removing the locked-period check from `lock_period_for_posting` each fail the intended assertions. A mutation of the actor gate was inconclusive (it broke unrelated things) |
| Backfill | the migration's backfill loop was run once for real: migrations 1 to 9, one pre-existing corporation (March year end), then migrations 10 to 12: it received 38 accounts, two fiscal years (2026-04-01..2027-03-31, 2027-04-01..2028-03-31) and 24 periods |
| Ledger `EXPLAIN` | 2.4 M lines, Owner of 60 corporations: report-shaped queries 1 to 18 ms with one InitPlan and a leading-column index condition; `post_entry` about 0.4 ms (LEDGER-EXPLAIN.md) |

**Invariants proven (pgTAP, rolled-back transactions):** every posted entry balances and an unbalanced or malformed payload persists nothing; ledger rows cannot be updated, deleted or truncated by any role (owner included) and no role can insert directly; the same key posts once, a different payload under the same key is rejected, a legitimate repeat on its own source row posts; nothing posts into a locked period or closed year (no exception for any entry kind); unlock then post then relock writes lock, unlock and relock events with snapshots; close posts its closing entry through `post_entry` and reopen reverses it; `allow_manual_posting = false` accounts refuse free-form entries and shareholder-loan lines need `shareholder_id`; ledger tables are tenant-isolated for every role (two workspaces, three corporations, scoped members, Viewer, anon, secret key); views are `security_invoker`; the trial balance sums to zero after scripted sequences. **Concurrency (real parallel connections and PostgREST):** 50 parallel posts with one key produce one entry; payload races never create a second entry; 20 post-versus-lock and 10 post-versus-unlock races never land a post in a locked period (the snapshot equals the settled ledger); parallel numbering is gapless including after refused posts; a close racing posts leaves every revenue and expense account of the year at zero; a line cannot be appended to an entry posted by an earlier transaction.

**Fable (Reviews 10 and 11):** design consult before the SQL; code review after the tests had already run (the prompt asked for before: stated honestly in Review 11). Review 11 found four things fixed before this gate: reversals mirrored only account and amount (now every dimension, one `reversal_lines` builder), the period guard silently skipped deletes, the actor gate skipped read-only checks for read capabilities, the benchmark script was unguarded. The completion consult is Review 12 (four blocking items, all fixed: CI push, close/reopen idempotent under concurrency, stale records, in-place spec text). One defect was found by the Node test, not by Fable (the deferred trigger could not run at COMMIT under `service_role`, D-64).

## What exists now (Phase 2a)

- **Database** (`supabase/migrations/`, 8 files): profiles, workspaces, members, corporations, `corporation_members` (effective access), invitations, entitlements, notifications, documents, append-only partitioned audit log, platform staff and support grants (tables plus owner approve/revoke), rate limits, `ref.role_capabilities` seeded from the TypeScript matrix, table classes, the Data API guard pattern, a private `documents` bucket with a tenant-aware read policy. RLS on every table; definer functions owned by the non-bypass role `nl_definer`; default privileges revoked. Deployed truth: `docs/security/RLS-POLICIES.md`.
- **API** (`apps/web/src/app/api/v1`, 19 routes): guards `withPublic/withUser/withWorkspace/withTenant`, tenant resolution (404 for ids that are not yours), role checks, shared Zod schemas, error format, Postgres-backed rate limits, CSRF check for cookie sessions, document upload/finalize/download, audit-log read.
- **Web**: real register, confirm-by-email, login (password, magic link, TOTP step), forgot/reset password, logout, onboarding, app shell with corporation switcher, team page (members, invitations, roles), security page (TOTP enrolment), invitation acceptance, responsibility notice. CSP with per-request nonce and security headers.
- **Permission matrix** in one place: `packages/domain/src/permissions/matrix.ts`.

## Verified (all exit 0 on 2026-11-14, local Supabase stack, PostgreSQL 17.11)

| Check | Result |
|---|---|
| `pnpm verify` (format, typecheck, lint, unit, build) | pass (domain 82, validation 9, web 20, design-tokens 55, api-client 2) |
| `pnpm exec supabase db reset` then `pnpm test:db` (pgTAP) | 9 files, **337 assertions pass** on a fresh database (incl. 14 for the MFA gate) |
| `pnpm check:db-types` | generated types match the schema |
| `pnpm test:integration` | **52 HTTP tests** (Auth, PostgREST, Storage, Realtime, real TOTP, cross-tenant, removed member with a pre-removal token, matrix drift) + **21 API handler tests** pass |
| `pnpm build` + `pnpm check:bundle` | no secret key material in 31 client files; the scan fails on a planted secret (checked) |
| `pnpm test:e2e` | **145 pass** (3 consecutive local runs, and in CI minus screenshots): 7 real sign-in flows (password login, logout and redirect, sign-in audited, password reset by email from Mailpit, magic link, reused link, TOTP enrolment in the UI and TOTP step at login), axe (WCAG 2.2 A/AA) on public, signed-in and onboarding pages in both themes, mobile width, overlays, keyboard, CSP header and no CSP console violations |
| Spikes 1 to 8 | run; results in DECISIONS D-50 to D-57 |
| Browser pane | registered, confirmed by email, onboarded, viewed dashboard, team and security (QR renders under the CSP) at desktop, and mobile light |

Screenshots: 108 in `apps/web/test-results/screens/` (git-ignored). I opened 8 distinct ones in this phase (onboarding mobile, team desktop, app drawer, plus the live pages above); the rest were not individually viewed.

## Not done / not verified

- CI ran the E2E job's first attempt red on a real keyboard-accessibility defect (scrollable members table), fixed in the next commit; the CI run above is the green one.
- **Nothing was run against a hosted Supabase project** (stop gate 4): hosted function ownership, exposed schemas, asymmetric JWT keys and Auth settings are unverified. Google OAuth is config-ready and untested. See `docs/security/SECURITY-LIMITATIONS.md`.
- No Phase 2b work: no ledger, fiscal periods or posting functions. The guard pattern is proven on throw-away tables only. Ledger `EXPLAIN` is deferred to 2b.
- Email delivery of invitations (Phase 7); document download audit; staff support request path; malware scanning.
- Concurrency tests for racing membership changes; a manual screen-reader pass.
- The pgTAP suite first ran during development before the second Fable consultation (stated in FABLE-REVIEWS Review 7); everything was re-run after the fixes.

## Owner decisions

**Phase 2b gate: please confirm or change** (all recorded as built; LEDGER-LIMITATIONS 12 to 16): (1) **changed at the gate: an earlier closed year can be reopened with an explicit flag (default stays closed)**; months stay locked after a reopen, a month of a closed year is unlocked by reopening its year, years close in order; (2) only the current and next fiscal year are provisioned, other dates are refused until a year is generated; (3) Owner and Admin (not Accountant) generate fiscal years; (4) the closing entry is computed in SQL, not in `packages/domain` (D-69); (5) creating a corporation fails if ledger provisioning fails; (6) `report.read` shows raw payroll and shareholder-loan lines to Owner, Admin, Bookkeeper and Accountant; (7) the 53-week fiscal-year cap is unverified: a CPA question. Still open from 2a: creating the **staging Supabase project** in `ca-central-1`, the 24-hour MFA delay (D-62), Google OAuth at domain time.

## Known defects / caveats

- Ledger rows cannot be deleted by design, so integration runs leave ledger data (and test corporations) behind; pgTAP still passes on such a database (checked).

- ESLint 10 plugin caveat (D-39); TypeScript 6.0.3 (D-38); Corepack shims in `~/.local/bin` (D-40).
- Every page is now dynamically rendered (nonce CSP, D-58), so marketing pages lose static prerendering.
- Local clocks: the Docker VM runs about 0.4 s ahead of the host (found by a test; the audit route no longer uses the app clock as an upper bound).
- pgTAP is most meaningful on a freshly reset database; integration runs leave data behind (the suites tolerate it).

## Side effects on this machine (disclosed)

All Phase 1 items still apply. Phase 2a additionally: started the Colima VM (`colima start`); pulled more Supabase images (auth, storage, realtime, mailpit, postgres-meta); started the NorthLedger local stack on ports 544xx (still running); created local Supabase users and data in that stack; wrote git-ignored `apps/web/.env.local` with the local demo keys; ran `pkill -f "next start"` and `pkill -f "next dev -p 3001"` (my own servers only); the other project's (`project-athlete`) containers were left running. No cloud project, domain or paid resource was created.

## Next step

Owner: read the Phase 2b hand-off, `docs/database/LEDGER-LIMITATIONS.md` and the seven confirmations above, then accept Phase 2b or list changes. Phase 3 (core business: onboarding, shareholders, clients, contracts, time, suppliers, documents) starts in a new session after that and builds the first workflows on `private.workflow_gate`, `ledger.post_entry` and `guard_period_locked`.

---

## Phase 8 — PWA and API completeness (parallel builder thread; branch `phase-8-pwa-api`, cut from `main` at 7ab35c3 after PR 8)

**Updated:** 2026-11-28. Built (details: DECISIONS D-8A-1 to D-8A-5, `docs/api/README.md`, `docs/mobile/SYNC-AND-IDEMPOTENCY.md`, MOBILE-STRATEGY section 7): installable PWA (manifest, icons, shell-only service worker cleared on sign-out, offline page, install prompt); generated OpenAPI (178 operations), typed client in `packages/api-client`, capability-to-endpoint map; `Idempotency-Key` on every POST; `updatedSince` incremental sync on seven lists; device-token storage and `/me/devices`; API-only core-journey test; static portability guard for the shared packages. Migrations `20261215100000` (device tokens), `...100100` (`expense_overview.updated_at`), `...100200` (idempotency keys); pgTAP 116 and 117; catalog test allowlists extended (workflow functions, Phase 8: 4). **Billing files untouched.**

**Verification status: see the run noted in the hand-off.** Locally (no Docker, so no database): type check, lint, the unit tests of every package and `pnpm format:check` pass; the production build compiles. **Not run locally, CI only:** pgTAP (`supabase/tests/database/116`, `117`, and the catalog test), the integration tests (including `api-journey.integration.test.ts`) and the Playwright specs (`e2e/pwa.spec.ts`, the sign-out cache test in `auth-flows.spec.ts`). The generated `database.types.ts` additions were written by hand to match what the generator emits; `pnpm check:db-types` in CI is the judge.

**Not built / caveats:** see MOBILE-STRATEGY section 7 (no Expo scratch app, no response schemas, no tombstones, no Lighthouse, no push sending, STORE-POLICIES not written, no phone-width screenshots reviewed). Opus 5.5 advisor review of the API audit and the sync and idempotency design was **not** requested from this thread (the advisor is the coordinator's to schedule). Merge note: the catalog test allowlist and `database.types.ts` are edited by several threads; expect a trivial conflict with the tasks and billing branches.

---

## Phase 9 — Expo app, first slice (builder thread; branch `phase-9-mobile`, cut from `main` after PR 12)

**Updated:** 2026-11-28. Built: delete tombstones for sync (`ops.sync_deletions`, trigger, `workflow.sync_deletions`, `GET /corporations/{id}/sync/deletions`; D-9-1), response schemas for the app's operations in OpenAPI and the typed client (D-9-2), and `apps/mobile` (sign-in, biometric unlock, corporation switcher, receipt capture, expense drafts, time entry, encrypted offline queue). Details and the honest not-done list: `docs/mobile/MOBILE-STRATEGY.md` section 8.

**Verification:** locally, type check, lint and unit tests (queue: 9 tests) for the mobile app, all packages and web, and `expo export --platform android` succeeds. pgTAP, the API journey integration test and e2e run only in CI (no Docker here); see the PR for their result. Not run on a phone or simulator.

## Phase 9b — more tombstones, store checklist, form tests (branch `phase-9b-tombstones`)

**Updated:** 2026-11-29. Built: tombstones for clients, contracts, documents and mileage logs (migration 20261223100000, pgTAP 118 extended, response schema and OpenAPI regenerated; D-9-3); `docs/mobile/STORE-POLICIES.md`; `src/forms/build.ts` with 8 new unit tests, used by the time, trip and expense screens (D-9-4).

**Not done:** `STORE-POLICIES.md` is built from store pages found by search, not read in full: verify before submitting. Screens are still not rendered in any test and the app has not run on a device. The new pgTAP assertions run only in CI.

## Phase 9c — screen tests, erasure check (branch `phase-9c-screens`)

**Updated:** 2026-11-29. Built: 16 jest-expo screen tests (D-9-5); migration 20261224100000 so the tombstone triggers are exempt during workspace erasure, found by the check you asked for (D-9-6), with two new pgTAP assertions in 117; `STORE-POLICIES.md` marked unverified.

**Not done:** no run on a device or simulator (owner's step). Screen-reader behaviour is only checked through accessibility roles and labels in the tests. The new pgTAP checks run only in CI.
