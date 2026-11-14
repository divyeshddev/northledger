# NorthLedger — Open Questions for the Owner

> **Numbering:** questions here are owner questions **OQ-n**. They are unrelated to the Phase 0 review questions "Q1–Q20" in `FABLE-REVIEWS.md`.

**Status: DRAFT v0.2 (Phase 0, reconciled with Fable reviews 1–2; awaiting owner approval).** Items that need your decision. Each lists what I recommend. Items marked ⚑ change schema, security or accounting behaviour (CLAUDE.md §2: ask the owner).

## Owner answers received (2026-11-13)

| # | Answer | What it means for the design |
|---|---|---|
| OQ-1 | Canada region; if unavailable, USA; free plan wherever possible | `ca-central-1` exists, so Canada. **Caveat (docs agent, source-checked):** automatic daily backups and PITR are documented for Pro and above only, and the Free plan's backup retention is not stated. Free is fine for local/dev/staging; **real customer financial data should not live on a plan with no documented backups**. Production plan decision is deferred until before launch (Phase 10 gate). Whether Free projects pause when idle is UNVERIFIED. |
| OQ-4 | Sentry in the **US** | Disclosed vendor-register exception; mandatory scrubbing of figures/PII before events leave the app. |
| OQ-5 | Resend (**US**) | Disclosed exception; no financial figures in email bodies; privacy policy must state it (lawyer review). |
| OQ-8 | No CPA yet; will assign later | Phase 5 gate stands: Quick Method, payroll estimates, cash-basis and the other gated items stay recordkeeping-only until a CPA signs off. |
| OQ-12 | Back up files to a home hard drive now, NAS later | Accepted as an early-stage plan. Conditions recorded: encrypted drive, at least two copies, restore test (Phase 10), and customer files are personal/business data, so access and encryption must be documented. Not suitable once real customers are paying without an off-site copy. |
| OQ-23 | Accountant role gets no new powers. The app must state that the user is responsible for their own filings and verification with the government, should take advice from a certified CPA, and that NorthLedger facilitates the process and does not replace a CPA | Add a standing in-product notice (onboarding, GST/HST area, year-end package, footer of every export) and a "draft until lawyer-reviewed" wording; matrix unchanged. |
| OQ-2 | Create the GitHub repository now | Done 2026-11-13: local git repo on `main` and a **private** GitHub repository `divyeshddev/northledger`; Phase 0 documents committed as the baseline. One branch per phase from here. |
| OQ-6 | **Unlock and relock** (not an adjustment period) | Period-lock design changed (DECISIONS D-7; ACCOUNTING-MODEL §4). Sent for advisor review because it touches ledger locking. |
| OQ-13 | **Split Phase 2 into 2a and 2b** | 2a = auth, tenancy, RLS, storage, API skeleton, audit (owner gate: cross-tenant results); 2b = ledger primitives and tests, no screens. ROADMAP updated; `prompts/02-auth-tenant-security.md` is yours and was not edited — the split is applied by instruction when Phase 2 starts. |
| OQ-21 | Item by item: **postpone** foreign-currency screens and asset-sale postings. **Keep in the first release:** cash-basis P&L, unpaid supplier bills, loan and corporate-tax-instalment screens | See DECISIONS D-34. Cash-basis P&L stays in scope but **gated**: it ships to users only after a CPA validates it (OQ-8: no CPA yet), otherwise the report shows "cash received and paid" only. Foreign-currency documents still work with a user-entered rate and post realized FX automatically (ledger correctness), without rate suggestions, FX screens or revaluation. Asset sales are recorded for the accountant (R15), not auto-posted. |

| # | Question | Recommendation | Blocks |
|---|---|---|---|
| OQ-1 | ⚑ Create the Supabase production/staging projects in `ca-central-1` and choose the plan (Pro + PITR add-on). Supabase region is probably not changeable later (docs silent) — confirm region before creating. | Yes, `ca-central-1`; create at the start of Phase 2 (stop gate 4: costs money). | Phase 2 |
| OQ-2 | The folder is **not a git repository**. CLAUDE.md expects one branch per phase and CI. May I run `git init` and create the GitHub repo? (GitHub account/repo creation is yours.) | Yes: init locally in Phase 1, you create the remote. | Phase 1 |
| OQ-3 | ⚑ What may a **Viewer** see? Default drafted: business records and reports but **not** payroll, dividends, shareholder loan, bank balances, audit. | Keep conservative default; allow owner to grant extra categories per viewer later. | Phase 2 matrix |
| OQ-4 | ⚑ Error monitoring data region: Sentry offers only US or EU (no Canada). Accept EU or US with strict scrubbing, or self-host/alternative? | Sentry **EU** with scrubbing, disclosed in the vendor register. | Phase 1 CI/monitoring |
| OQ-5 | ⚑ Email: Resend has no Canadian region and stores account data in the US. Accept as a disclosed exception, or choose another provider? | Accept for transactional email only; no financial figures in bodies; disclose; re-evaluate before launch. | Phase 7 |
| OQ-6 | ⚑ Confirm the period-lock resolution (D-7): monthly locks plus one adjustment period per fiscal year open until year close, so the Accountant can post year-end adjustments after GST/HST periods are filed, but never touching GST control accounts of a filed period. | Approve. Alternative (unlock-and-relock) is simpler but weakens "locked means locked". | Phase 2 schema |
| OQ-7 | Retention/deletion policy wording and **legal review** of Terms, Privacy, retention (six-year rule verified on CRA page; PIPEDA/provincial/CASL not yet reviewed). | Engage a lawyer before beta; docs stay marked DRAFT. | Phase 10 |
| OQ-8 | Who validates tax/payroll logic? Engage a CPA (chart of accounts, posting rules R1–R20, GST/HST worksheet, GIFI mapping, year-end package) and, if payroll estimates are ever offered, a payroll specialist. | Engage a CPA before Phase 5 starts; a short paid review per phase. | Phase 5–6 gates |
| OQ-9 | Cash-basis P&L by proportional settlement: ship, or ship only "cash received/paid" reports until a CPA confirms? | Ship accrual + cash-movement only until CPA confirms. | Phase 6 |
| OQ-10 | Moving a corporation between workspaces: needed? (Unsupported in MVP; mass re-key.) | Not needed; offer export/import. | — |
| OQ-11 | If a workspace owner is locked out, what verified break-glass process lets support act (identity checks, legal sign-off)? | Define with legal counsel; until then support cannot access data without owner. | Phase 7 |
| OQ-12 | ⚑ Storage backup: Supabase database backups/PITR do **not** include Storage files. Approve a scheduled copy of the `documents` bucket to a second private Canadian bucket/provider (extra cost)? | Yes; restore-tested in Phase 10. | Phase 2 design, Phase 10 |
| OQ-13 | ⚑ Option: split Phase 2 into **2a** (auth/tenancy/RLS/storage/API/audit; owner gate) and **2b** (ledger primitives, `post_entry`, concurrency tests, no UI) — this edits two of your phase prompts, so it is your decision. Default if unanswered: spec order (ledger in Phase 4). | Split into 2a/2b (cleaner gate, ledger risk surfaces earlier). | Phase 2 scope |
| OQ-23 | ⚑ Should the **Accountant** be allowed to run the dividend and payroll-approval workflows in the year-end adjustment period (e.g. credit a dividend to the shareholder loan), or must the Owner/Admin do so? The permission matrix currently denies both to the Accountant; the adjustment period does not widen it. | Keep denied; Accountant proposes via a free-form flagged adjustment or asks the Owner. | Phase 2 matrix, Phase 5 |
| OQ-21 | MVP cut line (Fable R2 Q17). Recommended cuts: cash-basis P&L (keep a cash-movement report), unpaid bills / accounts payable postings (record expenses when paid; keep columns), foreign-currency screens beyond storing rate and amount (keep columns and realized FX), capital-asset disposal postings (record only), loans payable and corporate-tax instalment UIs (accounts exist). The spec says the Part 4 additions "may not slip"; AP/FX/disposal postings are inside those. Your call. | Cut as listed to reduce build risk; revisit after customer interviews. | Phase 4 scope |
| OQ-22 | CPA questions to put to the validator (Phase 5 gate): (a) is a corporation-owned vehicle's personal use normally a taxable benefit rather than a loan charge; (b) Quick Method income posting and timing; (c) whether corporations may report on a cash basis; (d) T4/T5 tax-year derivation; (e) the per-km 5,000 km tier basis; (f) GST/HST rounding convention; (g) meals ITC/expense presentation. | Engage CPA (OQ-8). | Phase 5 |
| OQ-14 | Vercel plan: Pro likely needed (multi-region, 800 s functions, per-minute cron). Account and spend are yours. | Pro when Phase 7 starts; Hobby is enough for Phases 1–6 previews (verify limits then). | Phase 1/7 |
| OQ-15 | Tool installs for Phase 1 (no install done in Phase 0): Node pin (≥ 22.13), pnpm via corepack, Supabase CLI, Playwright browsers, Expo CLI. Approve list? | Approve; I list exact versions after checking each package's current docs. | Phase 1 |
| OQ-16 | Brand: keep "NorthLedger"? Domain/trademark availability is not checked (spec 3.1). Typeface licences (serif candidates) to be confirmed. | You or counsel check name/domain; fonts decided in Phase 1. | Marketing site |
| OQ-17 | Pricing hypothesis and plans (spec 21): to be validated with 5–10 contractors and ≥ 2 accountants before tiers are built; are interviews scheduled? | Start interviews in parallel to Phases 1–3. | Phase 7 |
| OQ-18 | Scope: provinces beyond HST ones (BC/MB/SK PST, QC QST) are not calculated in the MVP — acceptable for Ontario-first? | Yes. | Tax rules |
| OQ-19 | Quick Method: ship regular method first and gate Quick Method until a CPA validates the rate table and income posting? | Yes. | Phase 5 |
| OQ-20 | Shareholder loan: any corporation with **multiple shareholders** in MVP? Schema supports it; UX complexity grows. | Support multiple; test with two. | Phase 3 |

## Accounts and credentials needed before each phase

- **Before Phase 1:** nothing external (GitHub repo optional; OQ-2).
- **Before Phase 2:** Supabase account/organization + permission to create staging and production projects in `ca-central-1` (cost); Vercel account if previews are wanted (OQ-14); a GitHub repository for CI.
- **Before Phase 3–6:** none new (CPA engagement, OQ-8).
- **Before Phase 7:** Stripe account (test mode first; live later at the owner gate), domain/DNS, Resend account (OQ-5), Sentry org (OQ-4), business GST/HST registration position for our own subscription tax (accountant).
- **Before Phase 9:** Apple Developer and Google Play accounts; EAS (Expo) account; push provider.
