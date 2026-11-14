# NorthLedger — Architecture

**Status: DRAFT v0.2 (Phase 0, reconciled with Fable reviews 1–2; awaiting owner approval).** Not approved. Sections A, B, G of the Phase 0 prompt. Companion documents: `docs/database/SCHEMA.md`, `docs/security/*`, `docs/financial-model/ACCOUNTING-MODEL.md`, `docs/tax-rules/*`, `docs/design/DESIGN-SYSTEM.md`, `docs/mobile/MOBILE-STRATEGY.md`, `docs/implementation/ROADMAP.md`.

Facts about third-party products are from official pages fetched on 2026-11-13 (sources in section G). Anything not fetched is marked UNVERIFIED.

---

## A. Product architecture

### A.1 Architecture in ten lines

1. One Next.js (App Router) web app plus a versioned HTTP API (`/api/v1`) that is the only door for web data access and for the later Expo app.
2. All business and financial logic is plain TypeScript in `packages/domain` (decimal money, posting rules, tax rules, permissions). No React/Next/Supabase imports.
3. PostgreSQL (Supabase, Canada Central) is the system of record. RLS is on every tenant table. Tenant tables carry `workspace_id` + `corporation_id` and use composite foreign keys.
4. Access is resolved from a server-maintained, corporation-level table (`corporation_members`), never from user metadata or client-supplied IDs.
5. The double-entry ledger is the single source of financial truth. Reports and dashboard read only ledger-derived views.
6. There is exactly one write path into the ledger: `ledger.post_entry` (unexposed schema), reachable only through `workflow.*` definer functions that only `service_role` can execute, which enforce balance, idempotency, period lock, account/tenant ownership and per-source control totals in the database.
7. Source documents (invoice, expense, payroll run, dividend, …) change state and post in one database transaction through those workflow functions, with idempotency keys. The Data API is treated as hostile: financial tables accept drafts only; any non-draft transition outside `workflow.*` is rejected by trigger (Fable C1).
8. Tax and payroll figures come from effective-dated, source-cited rule versions. Anything unverified is recordkeeping-only and labelled.
9. Background work is a database scheduler (pg_cron) calling idempotent jobs recorded in `job_runs`.
10. Money crosses every boundary as decimal strings; clients never send tenant truth, only requests that are checked.

### A.2 Application boundaries

| Boundary | Responsibility | May import |
|---|---|---|
| `apps/web` UI (`app/(dashboard)`, `components/`, `features/`) | Rendering, forms, client state. Calls the API client. | `packages/api-client`, `packages/validation`, `packages/design-tokens`, `packages/domain` (pure formatting/calcs for previews only) |
| `apps/web/src/app/api/v1/**` route handlers | HTTP adapter: authenticate, resolve tenant, check permission, validate, call service, shape response | `server/*`, `packages/*` |
| `apps/web/src/server/**` service layer | Orchestration: loads documents, calls domain, calls DB workflow functions, audit, email, storage | `packages/domain`, `packages/validation`, Supabase server client |
| `packages/domain` | All calculations and rules | nothing external except a decimal library |
| `packages/validation` | Zod schemas, shared by forms, API, mobile | `zod`, `packages/domain` types only |
| `packages/api-client` | Typed client from the OpenAPI document | `fetch`, validation types |
| `supabase/` | Migrations, RLS, functions, pgTAP tests | — |

Server Actions and Server Components may call `server/*` for convenience. They hold no logic of their own (CLAUDE.md §7). A CI test enforces that every route under `api/v1` is wrapped by the tenant/permission wrapper or listed in an explicit public allowlist.

### A.2b User journeys

| Journey | Role | Path through the product (all via `/api/v1`) |
|---|---|---|
| First run | Owner | Register → verify email (MFA offered) → create workspace → create corporation → 5-step onboarding (profile, shareholders, GST/HST registration + method, bank/card accounts, opening balances or "ask my accountant") → dashboard with real empty states |
| Bill a contract | Owner/Admin/Bookkeeper | Client → contract → weekly time grid → "add unbilled time" on a draft invoice → proposed tax rate from client province (override with reason) → issue (number allocated, ledger posted atomically) → PDF → mark sent → record payment against bank account → balance derived |
| Spend | Owner/Bookkeeper | Capture receipt (camera/PWA/app) → expense draft (supplier, category, paid-by, business-use %) → post (ledger) → "I paid personally" credits the shareholder loan |
| Pay yourself | Owner/Admin | Record salary run (user-entered figures) and, separately, declare/settle dividend (bank or credited to loan); shareholder-loan statement shows effects |
| Month end | Owner/Accountant | Reconcile bank (manual) → GST/HST worksheet from ledger → mark filed (posts R13, locks period) |
| Year end | Accountant | Invited free seat → switch workspace → review "accountant review required" flags → unlock a locked month with a reason if needed → post adjusting entries → relock → generate year-end package → lock/close year |
| Limited access | Bookkeeper/Viewer | Invited to selected corporations only; sees nothing else; Viewer read-only per matrix |
| On the road | Any with capture right | Mobile: receipt, GPS trip (purpose required), time entry, glance at numbers; offline queue creates drafts |
| Leave | Owner | Export everything → closure request distinguishes closing the account from destroying statutory records (6-year rule) |

### A.3 Modules

Identity & workspace · Corporation settings · Shareholders · Clients/contacts · Contracts · Time · Invoicing (invoices, credit notes, payments, allocations) · Suppliers · Expenses & receipts · Vehicles & mileage · Capital assets · Payroll (records) · Dividends · Shareholder loan · Bank & credit card accounts and manual reconciliation · GST/HST · Ledger & chart of accounts · Period locking & year-end · Reporting · Documents · Tasks/reminders · Notifications · Audit · Billing/entitlements · CSV import · Platform admin · Jobs.

### A.4 Tenant and corporation hierarchy

```
auth.users ──< workspace_members >── workspaces ──< corporations ──< (every business table)
                    │                                    ▲
                    └──< corporation_members (user_id, corporation_id, effective role) ┘
```

- A user belongs to many workspaces; a workspace holds many corporations.
- `workspace_members.role` is the workspace-level role; `workspace_members.corporation_scope` is `all` or `selected`.
- `corporation_members` is the **effective-access table**: one row per (user, corporation) the user may touch, carrying the effective role. It is written only by `SECURITY DEFINER` membership functions and by triggers (on member add/change/remove and on corporation insert for `all`-scope members). RLS reads only this table. A removed member's rows are deleted in the same transaction, so access ends immediately (no cached claims decide data access).
- Accountants may be members of many workspaces; the workspace switcher lists workspaces from `workspace_members`.
- Platform staff are not workspace members and have no tenant policies. See TENANT-ISOLATION.md.

### A.5 API layer (web and mobile)

- Versioned route handlers at `/api/v1/...`. Bearer token = the user's Supabase access token (web cookie sessions are translated to the same path by the server client).
- Pipeline for every handler: authenticate (`getClaims()` on the proxy and handler) → resolve tenant (`X-Corporation-Id` header or path parameter is a *request*; accepted only if a `corporation_members` row exists for the caller) → check permission (`packages/domain/permissions`) → validate (shared Zod) → call service → return.
- The database client used in handlers is **user-scoped** (the user's JWT is forwarded), so RLS applies even if handler code has a bug. The secret/service key is used only in: the ledger poster module, job runners, webhook handlers, platform admin RPCs, and signed-URL issuing after a tenant check. A lint rule restricts importing the privileged client to those modules.
- Contract: money as decimal strings (`"1234.56"`), dates as `YYYY-MM-DD`, timestamps ISO-8601 UTC; list endpoints use keyset pagination and `updated_since` (tombstones through status, never hard delete); every `POST` accepts `Idempotency-Key` (stored in `api_idempotency` with a request hash; same key + same body returns the original response, same key + different body is 422).
- OpenAPI is generated from the Zod schemas; `api-client` is generated from OpenAPI (generator packages to be selected and verified in Phase 1).
- Rate limiting on auth, invitations, exports, writes (implementation selected in Phase 2).

### A.6 Domain services

Pure functions in `packages/domain`, each with unit tests: `money` (Decimal wrapper, named rounding modes), `dates` (fiscal year/period, corporation timezone), `accounting` (posting rule builders, one per source type), `invoicing`, `expenses`, `time`, `vehicles`, `payroll` (recordkeeping aggregates only until validated), `dividends`, `tax` (rule loader, GST/HST calculators, place of supply, Quick Method), `reporting` (shape of report outputs; SQL views produce rows), `permissions` (matrix).

Posting rules live **only** in TypeScript (CLAUDE.md §10.3: one implementation per calculation). The database does not re-derive economics; it verifies invariants and per-source-type **control totals** (e.g. for an invoice entry: the receivable debit equals the invoice total recomputed from its stored lines inside the transaction). See ACCOUNTING-MODEL.md.

### A.7 Frontend component architecture

`components/ui` (shadcn/Radix primitives themed from tokens) → `components/{layout,tables,forms,charts,financial}` (composed, presentational) → `features/<module>` (data hooks + screens, calling `api-client`). Pages stay thin. Financial display uses a single `<Money>` component (tabular numerals, Decimal-string input). No component computes a financial figure.

---

## B. Repository architecture

```
northledger/
  apps/web/            Next.js 16 App Router (+ src/server service layer, src/app/api/v1)
  apps/mobile/         Expo (Phase 9). Placeholder README only until then.
  packages/domain/     pure TS
  packages/validation/ Zod
  packages/api-client/ generated from OpenAPI
  packages/design-tokens/  tokens as TS + CSS variables export (web) + RN theme (mobile)
  packages/config/     tsconfig, eslint, vitest presets
  supabase/migrations/ supabase/tests/ (pgTAP) supabase/seed.sql (dev only)
  tests/{integration,api,e2e}/
  docs/ prompts/ .claude/ .github/workflows/
```

- Package manager **pnpm** workspaces + **Turborepo** (both documented as current; Expo's monorepo guide covers pnpm workspaces with `workspace:*`). Expo SDK 58's guide notes pnpm isolated installs mostly work from SDK 54 and gives `nodeLinker: hoisted` as the fallback. Phase 1 must spike an empty Expo app consuming `packages/domain` before the layout is frozen.
- Node: Expo SDK 58 requires ≥ 22.13; Next.js 16 requires ≥ 20.9; local machine has Node 26.7. `engines` will be `>=22.13`; the exact pinned major (LTS status) is verified in Phase 1. pnpm is not installed locally yet (no install is done in Phase 0).
- Ledger partitioning is **deferred** (Fable M1); keys are partition-ready.
- `apps/admin` is **not** a separate app in MVP (Fable M8: acceptable, no schema impact); `(admin)` route group per spec Part 24, protected as described in TENANT-ISOLATION.md. Revisit if Fable objects (see FABLE-REVIEWS.md).
- Dependency rule enforced by lint (`eslint-plugin-boundaries` or equivalent, verified in Phase 1): `packages/domain` and `packages/validation` may not import `apps/*`, React, Next, or Supabase.

---

## G. Technology choices

Every row: confirm/replace and why. **"Source-checked"** = reported by the read-only `docs` helper agent from an official page on 2026-11-13 (not independently read by me; CLAUDE.md §4 says agent findings are not verified until checked). **"npm-checked"** = I ran read-only `npm view` on 2026-11-13: `next` 16.4.6, `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.0, `expo` 58.0.25, `react-native` 0.88.1, `turbo` 2.11.11 (these match the agent's Next.js and Expo figures).

| Concern | Decision | Reason / evidence |
|---|---|---|
| Web framework | **Next.js 16.x App Router**, TypeScript strict | Source-checked and npm-checked: v16.4.6 latest release; App Router recommended; Node ≥ 20.9. v16 changes we adopt: `proxy.ts` replaces `middleware.ts` (Node runtime only), async `params`/`cookies()`, `next lint` removed (we use ESLint/Biome CLI directly), `revalidateTag(tag, profile)`. Caching Components (`cacheComponents`) is opt-in; we do **not** enable it for financial pages. |
| Auth | **Supabase Auth** with `@supabase/ssr` + `@supabase/supabase-js`; `getClaims()` for server verification | Source-checked: `getClaims()` is the guide's call to protect pages/data; `getSession()` must not be trusted. `@supabase/auth-helpers-*` deprecated. Exact package versions UNVERIFIED (pin in Phase 1 from npm). |
| Keys | New **publishable/secret** keys (`sb_publishable_…`, `sb_secret_…`). Env: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. | Source-checked: legacy `anon`/`service_role` are being deprecated "by the end of 2026". The spec's `.env` names in Part 28 are replaced. Secret key never ships to browser/mobile. |
| Database | **Supabase Postgres, region Canada (Central) `ca-central-1`** | Source-checked: region exists. Region choice cannot be assumed changeable (UNVERIFIED) → decide before creating the project (stop gate 4). |
| Backups | Pro plan minimum; **PITR add-on** for production | Source-checked: Pro = 7 daily backups, PITR is a paid add-on (7-day ≈ $100/mo on the page; enabling PITR stops daily backups). Restore test is a Phase 10 gate. |
| Storage | Supabase Storage private buckets, DB-generated tenant-prefixed paths, RLS on `storage.objects`, short-lived signed URLs. **Storage objects are not covered by Supabase database backups/PITR (source-checked)** → separate scheduled copy to a second Canadian bucket/provider (owner decision on cost, OPEN-QUESTIONS OQ-12). | Source-checked: policies live on `storage.objects`; uploads need INSERT (upsert needs SELECT+UPDATE); `createSignedUrl(path, expiresIn)`. `createSignedUploadUrl` signature UNVERIFIED → Phase 2 spike. |
| Scheduler | **pg_cron (Supabase Cron)** as the single scheduler. Pure-SQL jobs run in the DB; app-code jobs are invoked with `pg_net` → an internal route authenticated by a job-specific HMAC secret in Vault (not the secret key). Idempotency: `ops.job_runs` unique `(job_name, idempotency_key)`. Fan-out (Fable M9): the cron tick only enqueues one `ops.job_queue` row per corporation; workers (Vercel route invoked by pg_net, or an Edge Function) claim bounded batches with `FOR UPDATE SKIP LOCKED`. | Source-checked: Cron is pg_cron; docs recommend ≤ 8 concurrent jobs and ≤ 10 min each; pg_net writes the request (including headers) to `net.http_request_queue` where a DB login role can read it → never put the secret key there. Vercel Cron Jobs are documented as **legacy, migrating to Schedules**, with conflicting Hobby frequency pages and no retries → not chosen as the primary. Fallback: Vercel Schedules (CRON_SECRET bearer). No official idempotency pattern exists in the docs, so ours is application-defined. pg_net doc has an internal contradiction (POST-only vs `http_get`) → Phase 7 spike. |
| Hosting | **Vercel**, functions pinned to `yul1` (Montréal) | Source-checked: `yul1` = ca-central-1; `regions` in `vercel.json`; Pro up to 5 regions, default for new projects is `iad1`. Pro plan likely required for multi-region/duration; plan choice = owner decision (cost). |
| PDF | **`@react-pdf/renderer`** server-side (no headless browser) | Pure JS, no 50 MB Chromium binary. Next/Vercel compatibility and font handling are UNVERIFIED → Phase 1 spike with a real invoice PDF; fallback `@sparticuz/chromium` + `puppeteer-core` (Linux x64; ≥ 512 MB, 1600 MB recommended per README; Vercel support UNVERIFIED). |
| Email | **Resend** | Source-checked: no Canadian sending region (US, Ireland, São Paulo, Tokyo); account data (metadata, logs) stored in the US regardless. This conflicts with spec 22.8 "list every vendor and where it stores data." Mitigation: emails carry no financial figures beyond what the user sends; invoice PDFs go as signed links, not attachments (design option). Residency exception is an **owner decision** (OPEN-QUESTIONS OQ-5). |
| Error monitoring | **Sentry** (Next.js wizard setup), with scrubbing; org region **EU or US** (no Canada found), fixed at creation | Source-checked: only US (Iowa) and EU (Frankfurt). Owner decision; `beforeSend` scrubbing of figures/PII mandatory. |
| Analytics | **None in the MVP** beyond server-side activation counters stored in our own DB (no figures, no PII). Revisit PostHog (US/EU only, UNVERIFIED for Canada) / Plausible (EU only, visitor data stays in EU) at Phase 7. | Source-checked: neither has Canadian hosting. Avoids a new cross-border processor before launch. |
| Billing | **Stripe** Checkout + customer portal + webhooks; Stripe Tax evaluated for our own GST/HST | Source-checked: Stripe Tax lists Canada support (requirements vary by province). Stripe stores Canadian data in US (privacy-policy source, UNVERIFIED as official docs). Phase 7. |
| UI | Tailwind CSS + shadcn/ui + Radix; Lucide; Recharts; TanStack Table; React Hook Form + Zod | Confirmed from spec; versions pinned in Phase 1 after checking each package's current docs. Recharts accessibility/dark-mode contrast is checked in Phase 1 (alternative: visx). |
| Decimal | **decimal.js** wrapped in `Money` (scale 2 CAD; intermediate scale 8) | Confirmed; explicit rounding modes named (`HALF_UP_CENTS` for tax lines per rule, `HALF_EVEN` banned unless a rule says so). Postgres `numeric(19,2)` for document and ledger amounts (tax per group, allocated by largest remainder), `numeric(19,8)` for rates/FX. |
| Tests | Vitest, Playwright, pgTAP via `supabase test db` | Source-checked: CLI runs `pg_prove` in a container with `supabase/tests`; needs `supabase start`. Local Docker exists; **Supabase CLI is not installed** (install is a Phase 1 task, no owner stop gate: it is a dev tool, but it will be listed for approval per CLAUDE.md §10.10). pgTAP helpers: basejump-supabase_test_helpers (pinned) used by Supabase's guide. |
| CI | GitHub Actions: typecheck, lint, unit, pgTAP (service containers/`supabase start`), build, a11y (axe via Playwright), dependency audit, secret scan. | Repo is not yet a git repository (see STATUS). |
| Mobile | **Expo SDK 58 / React Native 0.88 / React 19.3** (Expo changelog 2026-10-15; min Node 22.13) | Verified. Native Apple sign-in: `expo-apple-authentication` (iOS only) + `signInWithIdToken`. Token storage: Supabase's `LargeSecureStore` pattern (AES key in SecureStore, encrypted session in AsyncStorage) because SecureStore had size limits. Google native sign-in library UNVERIFIED (Phase 9). |
| PWA | Maintained Next-compatible approach selected in Phase 8 (Serwist is a candidate; UNVERIFIED) | Not decided now. |

### Vendor data-location register (initial; owner must approve exceptions)

| Vendor | Data it receives | Where stored | Status |
|---|---|---|---|
| Supabase | All tenant data, files, auth | Canada (`ca-central-1`) | Compliant with 22.8 if project created there |
| Vercel | Request/response in function memory, logs | Function region `yul1`; logs/edge metadata location UNVERIFIED | Open |
| Resend | Recipient email, subject, bodies, metadata | **US** (account data) | Exception needed |
| Sentry | Scrubbed error events | **US or EU** | Exception needed |
| Home hard drive (owner, early stage; NAS later) | Copies of customer files (receipts, contracts) from Storage | Owner's home, Canada | Owner decision OQ-12; encryption, ≥ 2 copies, restore test; **not** acceptable once customers pay without an off-site copy; lawyer-review item (OQ-26) |
| Stripe | Subscriber billing identity | **US** (policy page; UNVERIFIED) | Normal for a payments processor; disclose |

---

## Cross-cutting rules adopted (summary)

- All privileged DB access through audited server modules; user-scoped client elsewhere.
- No derived money totals stored on rows (computed from source rows/ledger), except period snapshots at lock.
- `DATE` for business dates, `TIMESTAMPTZ` for events; period boundaries from `corporations.timezone` + fiscal year config.
- Labels (deductible %, "potentially deductible") never change ledger postings; they feed accountant workpapers only.
