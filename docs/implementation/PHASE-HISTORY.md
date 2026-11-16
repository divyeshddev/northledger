# NorthLedger — Phase history (phases 1 to 5)

A short record of what each phase delivered and how it was accepted, so history lives with the code. Detail and evidence per phase are in `STATUS.md`, `docs/architecture/DECISIONS.md` and `FABLE-REVIEWS.md`. Every rate and rule marked `model_extracted` is unverified by a person; **no CPA has validated any calculation** (OQ-29, OQ-30).

| Phase | Delivered | PR | Accepted by owner |
|---|---|---|---|
| 1 Foundation | Monorepo (`apps/web`, `packages/domain`, `packages/validation`, design tokens), design system, app shell, `Money` and date modules, CI skeleton | #1 | 2026-11-14 |
| 2a Auth, tenancy, security | Supabase Auth, workspaces, corporations, members, invitations, RLS on every tenant table, storage policies, `/api/v1` skeleton with `withTenant`, audit log, MFA gate, cross-tenant pgTAP suite (stop gate 2) | #2 | 2026-11-14 |
| 2b Ledger primitives | Double-entry ledger tables, fiscal years and periods, period locking, `post_entry`, immutability and guard triggers, concurrency tests | #3 | 2026-11-14 |
| 3 Core business | Onboarding, corporation settings, shareholders, clients, contracts, time tracking, suppliers, documents | #4 | 2026-11-14 |
| 4 Invoicing and financial workflows (partial) | Invoices, credit notes, payments, expenses, shareholder loan, mileage, GIFI mapping, receivable exits (void, write-off, refund). Foreign currency postponed indefinitely (D-103) | #5 | 2026-11-15 |
| 5 Compensation and tax tracking (partial) | Payroll recordkeeping (hand-entered amounts), dividends, GST/HST periods, worksheets and filing with period lock, year-end checklist and advisories. Quick Method estimate is **off** by default (D-116) | this PR | 2026-11-16 (owner, via the project thread) |

## Open at the end of Phase 5
- **OQ-30**: CPA review of payroll, dividends, GST/HST, Quick Method and year-end treatments is **not done**.
- Quick Method rates are `model_extracted` from a partial page read; the estimate stays off until a person re-reads the live page and a CPA signs off.
- Not built: payroll calculation, T4/T4A/ROE/T5 slips, instalments, corporate tax, PST/QST, bank reconciliation, foreign currency, R7b employee-paid expenses.
- Hosted Supabase and Vercel are unverified (stop gate 4: nothing created).
