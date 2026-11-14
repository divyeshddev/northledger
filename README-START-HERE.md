# NorthLedger Build Kit — Start Here

This folder replaces the single master prompt. The same requirements are here, reorganized so Claude Code can do the work one phase at a time, plus the additions from the review.

## What is in this folder

```text
Northledger/
|-- README-START-HERE.md      <- this file
|-- CLAUDE.md                 <- rules Claude Code reads every session
|-- .claude/                  <- your existing settings and search/grep/docs agents (unchanged)
|-- docs/
|   |-- PRODUCT-SPEC.md       <- the full product specification (v2)
|-- prompts/
    |-- 00-kickoff-architecture.md
    |-- 01-foundation.md
    |-- 02-auth-tenant-security.md        (Phase 2a)
    |-- 02b-ledger-primitives.md          (Phase 2b, added after Phase 0)
    |-- 03-core-business.md
    |-- 04-ledger-financial-workflows.md
    |-- 05-compensation-tax.md
    |-- 06-reporting-dashboard.md
    |-- 07-saas-commercial.md
    |-- 08-pwa-mobile-readiness.md
    |-- 09-native-mobile-apps.md
    |-- 10-launch-readiness.md
```

## How to use it

1. **This folder is the project.** Open Claude Code here. `CLAUDE.md` sits at the root, so Claude Code loads it automatically.
2. **Your advisor setup is already here.** `.claude/settings.json` sets Sonnet as the builder and Fable 5.2 as the advisor, and `.claude/agents/` holds the `search`, `grep` and `docs` agents. Phase 0 makes Claude Code prove the advisor works before it relies on it. Your earlier `CLAUDE.md` is kept in `docs/archive/CLAUDE-original.md`; its rules are folded into the new one.
3. **Start a session and paste `prompts/00-kickoff-architecture.md`.** It produces the architecture documents and the Fable review. It writes no application code.
4. **Read what it produced.** This is your first stop gate. Reply with approval or changes.
5. **Start a new session for each later phase** and paste that phase's prompt. A fresh session per phase keeps the context small and the quality high. Claude Code picks up where it left off from `docs/implementation/STATUS.md`.
6. **Do not skip the stop gates.** They are after Phase 0, after Phase 2, and before anything that costs money or goes to production.

## The phases at a glance

| # | Phase | You review at the end? |
|---|---|---|
| 0 | Architecture and Fable review | **Yes, required** |
| 1 | Foundation: monorepo, design system, app shell, CI | Look at the UI |
| 2 | Authentication and tenant security | **Yes, required** |
| 3 | Core business: onboarding, clients, contracts, time, documents | Try the flows |
| 4 | Ledger and financial workflows | Try the flows |
| 5 | Compensation and tax tracking | Try the flows |
| 6 | Reporting, dashboard, year-end package | Check the numbers |
| 7 | SaaS commercial features and billing | **Yes, before Stripe goes live** |
| 8 | PWA and mobile readiness | Try it on your phone |
| 9 | Native iOS and Android apps | **Yes, before store submission** |
| 10 | Launch readiness | **Yes, before first paying customer** |

## What changed from your original prompt

**Structure**

- One huge prompt became rules (`CLAUDE.md`), a spec, and eleven phase prompts.
- Human stop gates were added. Fable reviewing Sonnet is not the same as you reading the schema.
- Claude Code must prove the Fable advisor mechanism exists before relying on it.
- The stray `<escape>` tags were removed.

**Product additions** (all marked "Added in v2" in the spec)

- Shareholder loan account and shareholders as a real table.
- Double-entry ledger as the default position, with balance sheet, trial balance and general ledger export, mapped to GIFI codes.
- Bank and credit card accounts as tables.
- Time tracking that feeds invoices.
- Credit notes, safe invoice numbering and a clear multi-currency policy.
- Suppliers as a table and a capital asset register.
- GST/HST Quick Method, place of supply and restricted input tax credits.
- Period locking and year-end close.
- An Accountant role with a free seat.
- Corporate CRA references instead of only the sole-proprietor pages, plus a personal services business advisory.
- Platform operations: scheduler, CSV import, internal admin panel, CI, Canadian data region, record retention.

**For the mobile apps**

- A monorepo with shared domain and validation packages.
- A rule that every feature is reachable through a real API, so the apps can reuse it.
- A dedicated mobile phase: camera receipt capture, GPS mileage, offline queue, push reminders, Sign in with Apple.

**For monetization**

- Subscriptions sold on the web first, apps as companions, with the store billing rules checked before any in-app purchase work.
- Free accountant seats as the growth channel.
- GST/HST on your own subscriptions.
- A validation step with real contractors and accountants before the full build.

## Things only you can do

- Create the accounts (GitHub, Supabase, Vercel, Stripe, Apple Developer, Google Play) and supply credentials when Claude Code asks.
- Show the product to 5 to 10 incorporated contractors and two accountants early. Their reaction is worth more than any amount of polish.
- Have a lawyer review the Terms of Service and Privacy Policy before you charge anyone.
- Have an accountant (CPA) review the chart of accounts, the GST/HST logic and the year-end package before launch.
