# NorthLedger — Status

**Phase 1 accepted by the owner on 2026-11-14.** Branch `phase-1-foundation` was merged to `main` on 2026-11-14 (PR #1, merge commit `9c7b45e`). Phase 2a is in progress on branch `phase-2a-auth-tenant-security`.

**Last updated:** 2026-11-13 · **Phase:** 1 (Foundation) · **Branch:** `phase-1-foundation` · **State:** complete and verified; **GitHub Actions green** (run 43552555664: verify, e2e, database) on the pushed branch `phase-1-foundation`, since merged to `main` (PR #1, `9c7b45e`). Phase 2a began in a new session with `prompts/02-auth-tenant-security.md` after you accept Phase 1.

## Owner decisions in force (carried from Phase 0; still true)

- **Repository:** local git on `main` + private GitHub repo `divyeshddev/northledger`; one branch per phase.
- **OQ-1** Canada region, free plan "wherever possible" (backups/PITR are Pro+ only; production plan decided before launch). **OQ-4/OQ-5** Sentry and Resend in the US (disclosed). **OQ-8** no CPA yet (gated features stay recordkeeping-only). **OQ-12** home hard-drive backup now, NAS later. **OQ-23** no new Accountant powers; every export and key screen carries "you are responsible for your filings; consult a certified CPA; NorthLedger facilitates and does not replace one" (implemented in the marketing footer and About page).
- **OQ-6 / D-7** period locks: unlock and relock; unlocking never un-files a GST/HST return (OQ-24). **OQ-13/OQ-25** Phase 2 is split into **2a (security/tenancy, owner gate)** and **2b (ledger primitives, owner gate)**; `prompts/02` = 2a, `prompts/02b-ledger-primitives.md`, `prompts/04` updated. **OQ-21** postponed: foreign-currency screens, asset-sale postings. **OQ-15** Phase 1 tool installs approved (done: pnpm, Playwright Chromium, Supabase CLI as a devDependency; Expo CLI used through the throwaway spike only). **OQ-26** home-drive backup is on the lawyer-review list.

## What exists now

- Monorepo: `apps/web`, `apps/mobile` (README placeholder), `packages/{domain,validation,api-client,design-tokens,config}`, `supabase/` (local config + pgTAP skeleton), `.github/workflows/ci.yml` (`tests/` is not committed: git does not track empty folders; D-48).
- **Web app** (Next 16, Tailwind 4, Radix): marketing home, Features, Pricing, About, Contact, Privacy and Terms (marked draft pending legal review), Login and Register (interface only), app shell with a Dashboard empty state, `error.tsx`/`global-error.tsx`/`not-found`, robots and sitemap, unlisted dev component gallery.
- **Design system:** tokens in `packages/design-tokens` (light and dark designed separately, WCAG contrast tested), Newsreader + Inter, core components (button, input, field, select, dialog, popover, date picker, toaster, table, tabs, card, status badge, alert, skeleton, empty state, `Money`, `MoneyInput`).
- **`packages/domain`:** money (Decimal-backed `Money`, four named rounding policies, largest-remainder `allocate`, deterministic `formatMoney`, `parseMoneyInput`) and dates (strict ISO dates with integer calendar maths, fiscal years from a year-end or from explicit ranges, month/quarter periods, corporation-timezone dates with an injected clock). Import ban (React, Next, Supabase, `apps/*`) enforced by ESLint.
- Nothing on screen pretends to work: sidebar lists only Dashboard; no search, notifications, period selector or profile; corporation switcher is an inert "No corporation yet" label; login and register validate, then state that accounts are not available and nothing was sent; Pricing and Contact publish no prices, emails or forms.

## Verified (commands run in this session; all exit 0)

| Check | Result |
|---|---|
| `pnpm verify` (format, typecheck, lint, test, build) | pass, local (Node 26.7) and in CI (Node 22) |
| Unit tests | domain 72, design-tokens 55, web components 7, validation 3, api-client 2 |
| `pnpm test:e2e` against a production build | 101 pass locally: axe (WCAG 2.0/2.1/2.2 A and AA tags) on all 11 routes in light and dark at desktop width, at 375 px, and on open drawers, dialog, select, date popover and toast; keyboard and focus tests; 84 screenshots. In CI the 33 non-screenshot tests pass |
| pgTAP via `supabase test db` | 1 skeleton test passes locally (ports moved to 544xx because 54322 was taken by another project's container) and in CI |
| Expo spike (D-46) | Metro bundles `domain` and `validation` under pnpm 12; not run on device |
| Dev gallery guard | 404 without `ENABLE_DEV_GALLERY=1` (checked manually with `curl`) |
| CI | GitHub Actions run 43552555664 on `phase-1-foundation`: `verify`, `e2e`, `database` success |

**Screenshots (84, in `apps/web/test-results/screens/`, git-ignored; re-create with `pnpm test:e2e`).** I opened and read 19 distinct captures, covering every route at least once and the open states (app and marketing drawers, dialog, select, date popover, toast, form errors, "not available" alert). The other 65 are the same layouts at other widths and themes and were **not** individually viewed; automated axe and the 3-width layout of shared components is the only check on those.

## Not done / not verified

- A second advisor look at the final review-fix edits was not requested.
- Manual screen-reader pass (VoiceOver/NVDA) not done. axe does not cover everything.
- axe exempts one rule (`aria-hidden-focus`) in the open-Select state only; see the comment in `e2e/a11y.spec.ts`.
- Spikes (b) `@react-pdf/renderer` invoice PDF and (c) OpenAPI/client generator were **not done** (not in the phase prompt; PDF deployment check also needs a Vercel project, stop gate 4). Recorded in D-45.
- No Sentry, Vercel or Supabase cloud project, domain or Stripe product exists (stop gate 4). No CSP header yet.
- Brand name, domain, trademark and font licence text not independently checked (OQ-16). The logo mark is a first draft.
- GST/HST rounding policy is a placeholder (D-47); tax rules are untouched.
- The CRA/tax/Phase 0 "not verified" items from before are unchanged: nothing has been validated by a CPA or lawyer.
- Outstanding owner questions in OPEN-QUESTIONS.md remain as listed there (OQ-3 Viewer visibility and others); Phase 1 did not answer them.

## Known defects / caveats

- ESLint 10 with three plugins that only declare ESLint ≤ 9 support (D-39). TypeScript held at 6.0.3 (D-38).
- Sidebar collapse state is stored in `localStorage`; with storage blocked it still works for the page view but is not remembered.
- Home page hero is text-only: there are no product screenshots because there is no product. The spec's "realistic product screenshots" requirement cannot be met honestly yet.
- Corepack workaround on this machine (D-40): shims live in `~/.local/bin`.

## Side effects on this machine (disclosed)

A current Corepack was installed into `~/.local` (D-40); Docker images for the local Supabase stack were pulled; a Playwright Chromium build was downloaded; this project's local Supabase ports are 544xx. While checking that the dev-gallery guard returns 404, I ran `pkill -f next-server`, which would also have stopped any other project's Next.js server running on this machine at that moment. Another project's Supabase containers (`project-athlete`) were checked and left running.

## Next step

Owner: open the app (`pnpm dev`; look at `/`, `/dashboard`, `/login`, `/dev/components` in both themes), read the hand-off, and either accept Phase 1 or list changes. Then start Phase 2a in a new session. Phase 2a is stop gate 2 (cross-tenant test results) and needs the owner's approval before any Supabase cloud project is created.
