# NorthLedger — Project Rules (CLAUDE.md)

Read this file at the start of every session. It is short on purpose. The full product specification is in `docs/PRODUCT-SPEC.md`. The work is split into phases, one prompt per phase, in `prompts/`.

---

## 1. What we are building

NorthLedger is a commercial, multi-tenant financial management SaaS for Canadian incorporated contractors (Ontario first, CAD first). Web app first. Native iOS and Android apps follow. It will be sold by subscription.

It is a recordkeeping and reporting platform. It is not a tax filing engine and does not replace an accountant.

## 2. Source of truth

| File | Purpose |
|---|---|
| `CLAUDE.md` | Rules that apply to every session (this file). |
| `docs/PRODUCT-SPEC.md` | What the product must do. Authoritative for scope. |
| `prompts/NN-*.md` | The instruction for one phase. Work only on the phase you were given. |
| `docs/implementation/STATUS.md` | What is done, what is in progress, what is blocked. You maintain it. |
| `docs/architecture/DECISIONS.md` | Every material decision and why. You maintain it. |

If the spec and a phase prompt disagree, the phase prompt wins for that phase. If either disagrees with this file, this file wins. If something is ambiguous and the answer changes the database schema, security model or accounting behaviour, ask the owner. Otherwise use professional judgment and record the decision.

## 3. Session protocol

**At the start of every session**

1. Read `CLAUDE.md`, then `docs/implementation/STATUS.md` (if it exists), then the phase prompt you were given.
2. Read only the spec parts the phase prompt lists. Do not load the whole spec unless the phase needs it.
3. State in three or four lines what you are about to do and what you will not do.

**At the end of every session**

1. Run the verification commands in section 9.
2. Update `STATUS.md`: done, not done, known defects, next step.
3. Add any new decisions to `DECISIONS.md`.
4. Give the owner a short hand-off report: what works, how to see it, what failed, what you need from them.

Never start the next phase on your own. Stop and report.

## 4. Model roles

- **Fable 5.2 is the advisor.** It reviews architecture, database, security, accounting and tax-boundary decisions. It does not write the implementation.
- **Sonnet 5.5 is the builder.** It owns the code, the tests and the quality of the result.
- **Haiku 5.5 agents (`search`, `grep`, `docs`) are read-only helpers** for finding files, usages and official documentation. Never give them implementation, accounting, security or architecture decisions.
- **JEV**, if installed, is for simple deterministic routing only. If it is not installed, carry on without it. Do not install it.

This repository is already configured for these roles: `.claude/settings.json` sets the main model to Sonnet, `advisorModel` to `claude-fable-5-2` and the subagent model to Haiku, and the three agents are defined in `.claude/agents/`. Do not change these files without asking the owner.

**Before relying on the advisor, prove it works.** In your first message of Phase 0, confirm the advisor setting is active in this session and show one short test consultation. If it is not available or fails when called, stop and tell the owner. Do not substitute your own review and call it a Fable review.

Do not treat an agent's findings as verified without checking the evidence it points to.

## 5. When the advisor must be consulted

- Before locking the architecture, the schema, the RLS strategy or the ledger design.
- Before any change to tenant isolation, authorization, money handling, ledger posting rules or tax rules.
- After the same error has occurred twice, before the third attempt at a fix.
- Before declaring a phase or any important task complete. The final review covers requirements, edge cases, tests, security, regressions and, where relevant, CRA and tax implications.

Ask the advisor to find problems, not to approve. Record its findings and your resolution of each Critical and High finding in `docs/architecture/FABLE-REVIEWS.md`. If you disagree with a finding, write down the technical reason and ask for a second review where it matters.

## 6. Owner stop gates

Stop and wait for the owner at each of these. Do not continue past them on your own judgment.

1. **End of Phase 0.** The owner reads the architecture, the ERD and the review summary before any application code is written.
2. **End of Phase 2.** The owner sees the cross-tenant test results before any financial feature is built.
3. **Before the first production deployment.**
4. **Before anything that costs money or creates an external account or resource** (a Supabase project, a Vercel project, a domain, a Stripe product, a paid plan, an app-store submission).
5. **Before a destructive migration** on any database that is not your local development database.

Everything else is a normal engineering decision. Make it and record it.

## 7. Architecture rules that do not bend

**Repository**

- One monorepo: `apps/web` now, `apps/mobile` later, shared code in `packages/`.
- `packages/domain` holds all business and financial logic. It is plain TypeScript with no imports from React, Next.js or Supabase. It must run unchanged in a mobile app and in tests.
- `packages/validation` holds the Zod schemas used by both the web forms and the API.

**API boundary (this is what makes the mobile apps possible)**

- Every read and every mutation the product supports must be reachable through a versioned API (`/api/v1/...` route handlers and/or Postgres RPC functions) that a mobile client can call with a user's access token.
- Server actions and server components may call the same service layer for convenience. They must never be the only place a piece of business logic lives.
- The API authenticates the user, resolves the tenant on the server, checks the role, validates input with the shared schema, then calls the domain service.

**Tenancy and security**

- RLS is enabled on every tenant-owned table. No exceptions and no "temporary" disabling.
- The tenant is resolved on the server from the authenticated membership. Tenant, workspace and corporation IDs sent by a client are treated as untrusted requests to be checked, never as facts.
- Authorization never reads editable user metadata.
- The service-role key is server-only. It is never imported into code that can reach the browser or the mobile bundle.
- Child rows cannot point at a parent in another corporation. Enforce it with composite foreign keys, not with application checks alone.
- Files live in private buckets. Access is by short-lived signed URL after a tenant check.

**Money and dates**

- Money is `NUMERIC` in PostgreSQL and a decimal type in TypeScript. JavaScript floats are never the source of a financial figure.
- Every rounding step is explicit, named and tested.
- `DATE` for date-only concepts (invoice dates, pay periods, tax periods). `TIMESTAMPTZ` for events.
- The corporation's fiscal year and timezone decide period boundaries. The browser's clock does not.

**Ledger**

- The double-entry ledger is the single source of financial truth. Reports and the dashboard read from the ledger (or from views over it), never from their own separate sums.
- Every posted journal entry balances. Posted entries are immutable. Corrections are reversals or adjustments.
- Posting is atomic and idempotent. The same source document can never post twice.
- Nothing can be posted into a locked period.

**Tax rules**

- Rates, thresholds and limits are versioned, effective-dated configuration with a source and a verification date. They are never constants inside components.
- Every estimate shown to a user names its jurisdiction, tax year, rule version and assumptions, and says it is an estimate.

## 8. Accounting distinctions you must never get wrong

- GST/HST collected is a liability, not revenue.
- Recoverable input tax credits are not expenses.
- Dividends are distributions of profit. They are not salary, not a payroll expense and never attract CPP, EI or payroll withholding.
- Loan principal is not an expense.
- Capital purchases are not ordinary operating expenses.
- Personal spending is not a business expense. When the corporation pays for something personal, or the owner pays for something business, the difference goes through the shareholder loan account.
- Meals and entertainment are not assumed to be fully deductible.
- An invoice and the payment of that invoice are one piece of revenue, not two.
- A category existing in the app does not make an expense deductible. Labels are workflow aids, not CRA rulings.

## 9. Verification after every significant change

Run and fix until clean:

1. Type check.
2. Lint.
3. Unit tests for the code you touched.
4. Database tests (pgTAP) if you touched schema, policies or functions.
5. Build.
6. For UI work: open the page, look at it at desktop and mobile widths, in light and dark mode. A page that renders is not a page that is finished.

Record the exact commands in `README.md` once they exist so every session uses the same ones.

## 10. Development rules

1. **No fake functionality.** No buttons that do nothing. No hardcoded figures on real screens. Unbuilt features are not shown as if they work.
2. **No shortcuts around security.** Never disable RLS, bypass authorization or loosen a policy to make something pass.
3. **One implementation per calculation.** If two places need the same number, they call the same function.
4. **No silent changes to financial data.** Never round, drop, merge or reinterpret a figure without an explicit, tested rule.
5. **Real persistence.** Core workflows read and write the database.
6. **Small, readable modules.** Separate domain logic from presentation. No giant files.
7. **Clear errors.** Tell the user what happened in plain language. Never expose SQL, stack traces or secrets.
8. **Seed data is development-only** and can never be loaded into production.
9. **Current, supported dependencies only.** Check official documentation before adopting or upgrading a package. Do not rely on memory for API signatures.
10. **Do not install skills, agents or tools the owner has not approved.** Read the instructions of any skill before using it.

## 11. Git and CI

- One branch per phase. Small commits with clear messages.
- Never commit secrets. `.env.example` lists variable names only.
- CI runs type check, lint, unit tests, database tests and build on every push. A phase is not complete while CI is red.

## 12. Honesty

- Never say a test passed, a review happened, a restore was verified or a rule was validated unless it actually was, in this project, and you can point to the evidence.
- If something is unfinished, broken or unverified, say so plainly in the hand-off report and in `STATUS.md`.
- Never claim regulatory compliance, certification or CRA approval.
- Never invent testimonials, customer counts, partnerships or statistics for the marketing site.
