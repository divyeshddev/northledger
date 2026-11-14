# PHASE 0 — KICKOFF: ARCHITECTURE AND FABLE REVIEW

Paste this whole file into a new Claude Code session opened at the repository root.

---

You are the founding engineering team for **NorthLedger**, a premium, multi-tenant financial management SaaS for Canadian incorporated contractors. The web application comes first. Native iOS and Android apps follow. The product will be sold by subscription.

Act as a principal architect, senior full-stack engineer, financial software architect, PostgreSQL security specialist, product designer and QA lead working together.

**This phase produces documents, not application code.** Do not create the Next.js app, write migrations or build features in this session.

## Read first

1. `CLAUDE.md` — the rules for every session. Follow them exactly.
2. `docs/PRODUCT-SPEC.md` — the full specification. Read all of it for this phase. Sections marked "Added in v2" are requirements, not suggestions.
3. `README-START-HERE.md` — how the project is organized.

## Step 1 — Prove the working environment

Report, briefly:

- What already exists in the repository (framework, database config, Supabase integration, auth, environment variables, tests, deployment config, `.claude/` contents). Do not overwrite existing infrastructure.
- Which Claude Code skills, agents and MCP tools are available and relevant. Read the instructions of each skill you intend to use. Do not install anything.
- **The exact mechanism that routes a review to Fable 5.2**, and a one-line test call showing it responds. If you cannot find one or it fails, stop here and tell me. Do not substitute an ordinary internal review.
- Whether the read-only `search`, `grep` and `docs` agents exist. Use them for bounded lookups. If they do not exist, do the lookups yourself and say so.

## Step 2 — Verify current documentation

Use official sources. Do not rely on memory for versions or API shapes.

- Current stable Next.js App Router and the supported Supabase SSR auth approach for it.
- Supabase: RLS performance guidance, storage policies, key formats, scheduled jobs, available regions (we need a Canadian region).
- Monorepo tooling for a Next.js web app plus a future Expo app sharing TypeScript packages.
- Expo / React Native: current auth and secure-storage approach with Supabase, so the API design does not block it.
- Canadian references listed in Part 23 of the spec, including the corporate ones added in v2. Record each source URL and the date you checked it in `docs/tax-rules/CRA-REFERENCES.md`. Where you cannot verify a rule, mark it unverified.

## Step 3 — Write the proposed architecture

Cover every heading below. Be specific. Name tables, columns, policies, functions and packages.

**A. Product architecture** — application boundaries, modules, user journeys, workspace and corporation hierarchy, the API layer that both web and mobile will use, domain services, frontend component architecture.

**B. Repository architecture** — monorepo layout, what lives in `apps/web`, `packages/domain`, `packages/validation`, `packages/api-client`, and where `apps/mobile` will go.

**C. Database** — full PostgreSQL schema, ERD, foreign keys, composite tenant-scoped keys, indexes, constraints, migration strategy, soft-delete and retention policy. Resolve the schema issues listed in Part 18 "Added in v2".

**D. Multi-tenancy and security** — membership model, roles including Accountant, permission matrix, RLS strategy with example policies and their index support, storage security, server-side tenant resolution, platform-staff access, and a list of cross-tenant attack scenarios with how each is blocked.

**E. Financial architecture** — chart of accounts, the double-entry ledger, posting rules for every source document (invoice, payment, credit note, expense, payroll run, dividend, GST/HST remittance, shareholder loan movement, opening balances), idempotency, reversals, period locking, cash versus accrual reporting, multi-currency policy.

**F. Canadian tax and payroll boundaries** — what the product calculates, what it only records, what it labels as "accountant review required". Cover GST/HST regular and Quick Method, place of supply, restricted input tax credits, salary versus dividends, payroll recordkeeping, vehicle and mileage, capital assets, shareholder loan, and the personal services business advisory. State which calculations are too risky to ship without external validation.

**G. Technology choices** — each choice in Part 5 confirmed or replaced, with the reason. Include the scheduler, PDF generation, email, error monitoring, analytics, CI and the Supabase region.

**H. Design system** — brand direction, tokens, typography, navigation, component system, responsive behaviour, dark mode, accessibility.

**I. Mobile strategy** — how the web architecture supports the Expo app in Part 37 without rework.

**J. Roadmap** — confirm or adjust the phases in Part 25, with dependencies, risks, tests and exit criteria for each.

## Step 4 — Get the independent Fable 5.2 review

Give Fable the full proposal and the spec. Ask it to attack the design, not approve it. It must answer each of these with specifics:

1. Is this a sound commercial SaaS architecture?
2. Is the tenant hierarchy right? Can one user belong to many workspaces and one workspace hold many corporations without leaks?
3. Where could one tenant read or write another tenant's data? Consider IDs, storage paths, exports, invitations, RPC functions, views, and removed members.
4. Are the foreign keys and RLS policies robust and fast at scale?
5. Is the schema properly normalized? Where is derived data stored that should be computed?
6. Is the double-entry ledger design complete and correct? Can any path post an unbalanced, duplicate or back-dated entry into a locked period?
7. Are invoices, payments, credit notes, income and expenses separated so revenue cannot be double counted?
8. Is the shareholder loan modelled correctly for owner-paid expenses, personal use of corporate funds, dividends credited rather than paid, and mileage reimbursements?
9. Are salary and dividends correctly distinguished everywhere?
10. Are GST/HST concepts right: liability versus revenue, input tax credits, restricted credits, Quick Method, place of supply, filing periods?
11. Are payroll and tax boundaries appropriately conservative for Canada?
12. Are vehicles, mileage and capital assets modelled correctly?
13. Which calculations should not ship without validation by a CPA?
14. Does the API boundary really let a mobile app do everything the web app does?
15. Is the stack suitable and current?
16. What will hurt performance or cost at thousands of tenants?
17. What should be cut or simplified in the MVP?
18. What must be designed differently now to avoid an expensive rewrite later?
19. What requirements are missing?
20. What are the five most important risks?

Fable must classify each finding as **Critical** (resolve before implementation), **High** (should resolve before implementation), **Medium** (address in the relevant phase) or **Low** (future improvement), and give a concrete recommended change for each.

## Step 5 — Reconcile

For every Critical and High finding: accept it and change the design, or reject it with a written technical reason. Where you reject something material, ask Fable for a second look. Do not silently ignore anything. Then revise the schema, security model, financial architecture and roadmap.

## Step 6 — Write the deliverables

Create these files:

- `docs/architecture/ARCHITECTURE.md` — final architecture.
- `docs/architecture/DECISIONS.md` — decisions and reasons.
- `docs/architecture/FABLE-REVIEWS.md` — the review, every finding, and your resolution of each.
- `docs/database/SCHEMA.md` — final schema and ERD (Mermaid).
- `docs/security/TENANT-ISOLATION.md` and `docs/security/RLS-POLICIES.md` — including the permission matrix.
- `docs/financial-model/ACCOUNTING-MODEL.md` — chart of accounts, posting rules table, period locking, currency policy.
- `docs/tax-rules/CRA-REFERENCES.md` and `docs/tax-rules/CALCULATION-BOUNDARIES.md`.
- `docs/design/DESIGN-SYSTEM.md`.
- `docs/mobile/MOBILE-STRATEGY.md`.
- `docs/implementation/ROADMAP.md` and `docs/implementation/STATUS.md`.
- `docs/implementation/OPEN-QUESTIONS.md` — anything you need me to decide.

## Step 7 — Stop

End with a hand-off report of no more than one page:

- The architecture in ten lines.
- The five decisions I most need to understand.
- Fable's Critical and High findings and what you did about each.
- Open questions that need my answer.
- Accounts or credentials I will need to create before Phase 1 and Phase 2.
- Unresolved risks.

**Then stop and wait for my approval. Do not begin Phase 1.**

If the Fable advisor was unavailable at any point, say so plainly at the top of the report. Do not describe a review that did not happen.
