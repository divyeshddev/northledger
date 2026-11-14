# NorthLedger

Financial management SaaS for Canadian incorporated contractors (Ontario and CAD first). A recordkeeping and reporting platform; it is not a tax filing engine and does not replace an accountant.

**Status: Phase 1 (foundation).** A running skeleton with the real brand and design system. There is no authentication, no database and no financial feature yet; the app says so wherever it matters. See `docs/implementation/STATUS.md`.

## Requirements

- Node.js **22.13 or newer** (`.nvmrc` says 22; developed on 26).
- pnpm **12.18.0** via Corepack (`packageManager` in `package.json`). Corepack must be recent enough to verify npm's signing keys. If `corepack prepare` fails with "Cannot find matching keyid", update Corepack (`npm install -g corepack@latest`, or `--prefix ~/.local` if `/usr/local` is not writable) rather than disabling signature checks.
- Docker (only for the database tests).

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

Database tests (pgTAP through the Supabase CLI, needs Docker; skeleton only until Phase 2a):

```bash
pnpm exec supabase start -x studio,imgproxy,mailpit,edge-runtime,vector,logflare,realtime,storage-api,postgres-meta
pnpm test:db
pnpm exec supabase stop
```

## Layout

```
apps/web/              Next.js 16 App Router (marketing, auth screens, app shell)
apps/mobile/           placeholder; Expo app arrives in Phase 9
packages/domain/       pure TypeScript: money (decimal, named rounding), dates (fiscal years, timezones)
packages/validation/   Zod schemas shared by forms, API and mobile
packages/api-client/   typed transport for /api/v1 (endpoints are generated later)
packages/design-tokens/ colours, type, spacing, motion; generates the CSS variable file
packages/config/       shared tsconfig and ESLint presets
supabase/              local config and pgTAP tests (migrations start in Phase 2a)
docs/ prompts/         specification, architecture, phase prompts
```

`packages/domain` and `packages/validation` may not import React, Next.js, Supabase or `apps/*` (enforced by ESLint).

## Design tokens

Edit `packages/design-tokens/src/*.ts`, then run `pnpm --filter @northledger/design-tokens generate` to rewrite `tokens.css`. A test fails if `tokens.css` is stale or any text/background/focus pair falls below WCAG 2.2 AA in either theme.

## Dev-only component gallery

`/dev/components` shows every component in every state. In a production build it returns 404 unless `ENABLE_DEV_GALLERY=1` (the Playwright server sets it). It is unlisted and `noindex`; never set the flag in a real deployment.

## Environment

`.env.example` lists variable names only. Nothing is required to run Phase 1. Never commit real values.
