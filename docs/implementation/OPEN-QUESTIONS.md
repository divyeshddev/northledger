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
| OQ-6 | **Unlock and relock** (not an adjustment period) | Period-lock design changed (DECISIONS D-7; ACCOUNTING-MODEL §4) and reviewed by the advisor (Review 4). **Important consequence:** unlocking a month whose GST/HST return was filed does **not** un-file it (the return went to CRA and the app cannot take it back). Tax effects of a correction are reported in the **next open GST/HST period** and flagged for accountant review; there is no amended-return workflow in the first release. Confirmation requested (OQ-24). |
| OQ-13 | **Split Phase 2 into 2a and 2b** | 2a = auth, tenancy, RLS, storage, API skeleton, audit (owner gate: cross-tenant results); 2b = ledger primitives and tests, no screens. ROADMAP updated; `prompts/02-auth-tenant-security.md` is yours and was not edited — the split is applied by instruction when Phase 2 starts. |
| OQ-21 | Item by item: **postpone** foreign-currency screens and asset-sale postings. **Keep in the first release:** cash-basis P&L, unpaid supplier bills, loan and corporate-tax-instalment screens | See DECISIONS D-34. Cash-basis P&L stays in scope but **gated**: it ships to users only after a CPA validates it (OQ-8: no CPA yet), otherwise the report shows "cash received and paid" only. Foreign-currency documents still work with a user-entered rate and post realized FX automatically (ledger correctness), without rate suggestions, FX screens or revaluation. Asset sales are recorded for the accountant (R15), not auto-posted. |

| # | Question | Recommendation | Blocks |
|---|---|---|---|
| OQ-1 | ⚑ Create the Supabase production/staging projects in `ca-central-1` and choose the plan (Pro + PITR add-on). Supabase region is probably not changeable later (docs silent) — confirm region before creating. | Yes, `ca-central-1`; create at the start of Phase 2 (stop gate 4: costs money). | Phase 2 |
| OQ-2 | ✅ Answered: repository created (private GitHub repo `divyeshddev/northledger`). | — | — |
| OQ-3 | ✅ **Answered 2026-11-14: keep the conservative default** (D-63). Original question: ⚑ What may a **Viewer** see? Default drafted: business records and reports but **not** payroll, dividends, shareholder loan, bank balances, audit. | Keep conservative default; allow owner to grant extra categories per viewer later. | Phase 2 matrix |
| OQ-4 | ⚑ Error monitoring data region: Sentry offers only US or EU (no Canada). Accept EU or US with strict scrubbing, or self-host/alternative? | Sentry **EU** with scrubbing, disclosed in the vendor register. | Phase 1 CI/monitoring |
| OQ-5 | ⚑ Email: Resend has no Canadian region and stores account data in the US. Accept as a disclosed exception, or choose another provider? | Accept for transactional email only; no financial figures in bodies; disclose; re-evaluate before launch. | Phase 7 |
| OQ-6 | ✅ Answered: unlock and relock (see owner answers above and DECISIONS D-7). | — | — |
| OQ-7 | Retention/deletion policy wording and **legal review** of Terms, Privacy, retention (six-year rule verified on CRA page; PIPEDA/provincial/CASL not yet reviewed). | Engage a lawyer before beta; docs stay marked DRAFT. | Phase 10 |
| OQ-8 | Who validates tax/payroll logic? Engage a CPA (chart of accounts, posting rules R1–R20, GST/HST worksheet, GIFI mapping, year-end package) and, if payroll estimates are ever offered, a payroll specialist. | Engage a CPA before Phase 5 starts; a short paid review per phase. | Phase 5–6 gates |
| OQ-9 | Cash-basis P&L by proportional settlement: ship, or ship only "cash received/paid" reports until a CPA confirms? | Ship accrual + cash-movement only until CPA confirms. | Phase 6 |
| OQ-10 | Moving a corporation between workspaces: needed? (Unsupported in MVP; mass re-key.) | Not needed; offer export/import. | — |
| OQ-11 | If a workspace owner is locked out, what verified break-glass process lets support act (identity checks, legal sign-off)? | Define with legal counsel; until then support cannot access data without owner. | Phase 7 |
| OQ-12 | ⚑ Storage backup: Supabase database backups/PITR do **not** include Storage files. Approve a scheduled copy of the `documents` bucket to a second private Canadian bucket/provider (extra cost)? | Yes; restore-tested in Phase 10. | Phase 2 design, Phase 10 |
| OQ-13 | ✅ Answered: split into 2a and 2b (owner gate after each). | — | — |
| OQ-23 | ✅ Moot under unlock-and-relock; the owner's instruction (responsibility/CPA-advice notice, no new Accountant powers) is recorded above. | — | — |
| OQ-21 | ✅ Answered item by item (see owner answers above; DECISIONS D-34). | — | — |
| OQ-22 | CPA questions to put to the validator (Phase 5 gate): (a) is a corporation-owned vehicle's personal use normally a taxable benefit rather than a loan charge; (b) Quick Method income posting and timing; (c) whether corporations may report on a cash basis; (d) T4/T5 tax-year derivation; (e) the per-km 5,000 km tier basis; (f) GST/HST rounding convention; (g) meals ITC/expense presentation. | Engage CPA (OQ-8). | Phase 5 |
| OQ-14 | Vercel plan: Pro likely needed (multi-region, 800 s functions, per-minute cron). Account and spend are yours. | Pro when Phase 7 starts; Hobby is enough for Phases 1–6 previews (verify limits then). | Phase 1/7 |
| OQ-15 | ✅ **Approved 2026-11-13.** Installs happen at the start of the Phase 1 session (none were done in Phase 0), checking each tool's current official docs first and recording exact versions in `README.md`/DECISIONS. Approved list: Node pin at 22.13 or above (confirm the current LTS before pinning), pnpm via corepack, Supabase CLI, Playwright browsers, Expo CLI. Anything beyond this list needs fresh approval (CLAUDE.md §10.10). Original question: Tool installs for Phase 1 (no install done in Phase 0): Node pin (≥ 22.13), pnpm via corepack, Supabase CLI, Playwright browsers, Expo CLI. Approve list? | Approve; I list exact versions after checking each package's current docs. | Phase 1 |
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

## New questions from Review 4 (2026-11-13)

| # | Question | Recommendation |
|---|---|---|
| OQ-24 | ✅ **Accepted by the owner 2026-11-13.** Do you accept that **unlocking never un-files a GST/HST return** — later corrections are reported in the next open period and flagged for your accountant, and the first release has no amended-return feature? (Replaces my earlier wording that "a refiling may be needed".) | Yes. Filing is a fact about what was sent to CRA. |
| OQ-25 | ✅ **Approved 2026-11-13; done.** `prompts/02` is now Phase 2a, `prompts/02b-ledger-primitives.md` created, `prompts/04` updated. Original question: `prompts/02-auth-tenant-security.md` and `prompts/04-ledger-financial-workflows.md` are your files and still describe the old Phase 2 and Phase 4. May I add `prompts/02b-ledger-primitives.md` and edit prompts 02/04 so a fresh session builds exactly the split plan (2a security, 2b ledger foundation, Phase 4 workflows on top)? | Yes: otherwise a new session will follow the old prompts. |
| OQ-26 | ✅ **Approved 2026-11-13; done** (added to the lawyer-review list: Terms/Privacy/retention review now also covers customer files on a personal drive, encryption, access and retention). Original question: Home-drive file backup (OQ-12) is now in the vendor/data-location register. Add it to the list for the lawyer review (customer files on a personal drive, encryption, access, retention)? | Yes. |
| OQ-27 | **Reporting preference.** Spec 7.2 lists "reporting preference" in the financial settings without saying what it chooses. Built as a display preference (`accrual` or `cash`) that changes no accounting; whether a corporation may report on a cash basis at all is OQ-9. **Owner: what did you mean by it, and may it stay a display preference until OQ-9 is answered?** | Open |
| OQ-28 | **Phase 3 confirmations for the owner gate:** (1) the contract billing-model vocabulary and that time on non-time contracts is always non-billable (D-76); (2) the opening-balance line types and their direction (D-80); (3) Owner and Admin (not Bookkeeper or Accountant) create contracts; the Accountant writes shareholders, bank accounts and opening balances but no clients, contracts or time (matrix as seeded in 2a); (4) activity history on clients and contracts is visible to Owner, Admin and Accountant only (`audit.read`); (5) shareholder percentages are an advisory, not a constraint, and a class not adding to 100% is shown as information; (6) a CPA should confirm the GST/HST reporting-period rule for quarterly and annual filers (D-77) | Open |

