# NorthLedger

Financial management SaaS for Canadian incorporated contractors (Ontario and CAD first). A recordkeeping and reporting platform; it is not a tax filing engine and does not replace an accountant.

**Status: Phase 3 (core business management), awaiting the owner's review; it sits on top of the Phase 2b branch, which the owner accepted but which is not yet merged to `main`.** Real sign-in, workspaces, corporations, team and roles, row-level security, the double-entry ledger primitives (database only), and now guided onboarding, corporation settings with dated GST/HST and payroll history, shareholders, bank accounts, clients and contacts, contracts, time tracking, suppliers and a private document library, all through `/api/v1`. No invoice, payment, expense, ledger posting, tax calculation or report exists yet; the app says so wherever it matters. See `docs/implementation/STATUS.md`, `docs/security/SECURITY-LIMITATIONS.md` and `docs/database/LEDGER-LIMITATIONS.md`.

## Requirements

- Node.js **22.13 or newer** (`.nvmrc` says 22; developed on 26).
- pnpm **12.18.0** via Corepack (`packageManager` in `package.json`). Corepack must be recent enough to verify npm's signing keys. If `corepack prepare` fails with "Cannot find matching keyid", update Corepack (`npm install -g corepack@latest`, or `--prefix ~/.local` if `/usr/local` is not writable) rather than disabling signature checks.
- Docker (for the local Supabase stack: database tests, integration tests, E2E and the app itself). On macOS without Docker Desktop: `colima start`.

## Commands

```bash
pnpm install            # install everything (pnpm 12 blocks dependency build scripts unless listed in pnpm-workspace.yaml)
pnpm dev                # web app at http://localhost:3000
pnpm typecheck          # TypeScript, all packages (apps/web also runs `next typegen`)
pnpm lint               # ESLint, all packages
pnpm test               # Vitest unit tests, all packages
pnpm build              # production build
pnpm format:check       # Prettier (use `pnpm format` to fix)
pnpm verify             # format:check + typecheck + lint + test + build
```

End-to-end, accessibility and keyboard tests (Playwright, against a **production build**):

```bash
pnpm --filter @northledger/web exec playwright install chromium   # once
pnpm build
pnpm test:e2e                                                     # axe on every route in both themes, keyboard and focus tests, 66 screenshots
```

Screenshots are written to `apps/web/test-results/screens/` for human review (375 / 768 / 1280 px, light and dark). Add every new route to `apps/web/e2e/routes.ts`.

The app needs the local Supabase stack. Start it once (ports are 544xx so it can sit beside other projects), then copy the values `supabase status` prints into `apps/web/.env.local` (names in `apps/web/.env.example`; the file is git-ignored):

```bash
pnpm exec supabase start -x studio,imgproxy,edge-runtime,vector,logflare,postgres-meta   # first run pulls Docker images
pnpm exec supabase status                                                                 # URL, publishable key, secret key
pnpm dev                                                                                  # http://localhost:3000
pnpm exec supabase stop
```

Security and tenant-isolation tests (all need the stack running):

```bash
pnpm exec supabase db reset       # clean database from the migrations (pgTAP is most meaningful on a fresh one)
pnpm test:db                      # pgTAP: catalog, isolation, roles, membership, guard pattern, audit/storage/workflow, ledger (080-083), business records (090)
pnpm check:db-types               # generated database types match the schema (pnpm db:types rewrites them)
pnpm test:integration             # HTTP: Auth, PostgREST, Storage, Realtime, MFA, ledger concurrency, /api/v1 handlers (2a and Phase 3 business API) with real sign-ins
pnpm build && pnpm check:bundle   # no secret key material in anything shipped to browsers
pnpm test:e2e                     # needs the stack and a build; creates real users through the Auth admin API. CI runs it with --grep-invert screenshot; the screenshots (including populated pages, test-results/screens/data-*.png and form-*.png) are for human review
```

Email sent by the local stack (confirmation, magic link, reset) appears in Mailpit at http://127.0.0.1:54424.

## Layout

```
apps/web/              Next.js 16 App Router: marketing, auth, app shell, /api/v1 (src/app/api/v1), service layer (src/server)
apps/mobile/           Expo app (Phase 9): capture and offline queue on the public API
packages/domain/       pure TypeScript: money (decimal, named rounding), dates (fiscal years, timezones), the permission matrix
packages/validation/   Zod schemas shared by forms, API and mobile
packages/api-client/   typed transport for /api/v1 (endpoints are generated later)
packages/design-tokens/ colours, type, spacing, motion; generates the CSS variable file
packages/config/       shared tsconfig and ESLint presets
supabase/              local config, migrations and pgTAP tests
tests/integration/     HTTP tests against the local stack (Auth, PostgREST, Storage, Realtime)
scripts/               capability seed generator, bundle secret scan, types drift check
docs/ prompts/         specification, architecture, phase prompts
```

`packages/domain` and `packages/validation` may not import React, Next.js, Supabase or `apps/*` (enforced by ESLint).

## Design tokens

Edit `packages/design-tokens/src/*.ts`, then run `pnpm --filter @northledger/design-tokens generate` to rewrite `tokens.css`. A test fails if `tokens.css` is stale or any text/background/focus pair falls below WCAG 2.2 AA in either theme.

## Dev-only component gallery

`/dev/components` shows every component in every state. In a production build it returns 404 unless `ENABLE_DEV_GALLERY=1` (the Playwright server sets it). It is unlisted and `noindex`; never set the flag in a real deployment.

## Environment

`apps/web/.env.example` lists variable names only. The app needs the three Supabase variables (see above); `SUPABASE_SECRET_KEY` is server-only and must never be prefixed `NEXT_PUBLIC_`. Never commit real values.
