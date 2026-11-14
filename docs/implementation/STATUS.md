# NorthLedger — Status

**Last updated:** 2026-11-13 · **Phase:** 1 (Foundation) · **Branch:** `phase-1-foundation` · **State:** build complete and verified locally; **CI on GitHub not yet observed** (see "Not done"). Phase 2a has not started; it begins in a new session with `prompts/02-auth-tenant-security.md` after you accept Phase 1.

## What exists now

- Monorepo: `apps/web`, `apps/mobile` (README placeholder), `packages/{domain,validation,api-client,design-tokens,config}`, `supabase/` (local config + pgTAP skeleton), `tests/` (empty dirs), `.github/workflows/ci.yml`.
- **Web app** (Next 16, Tailwind 4, Radix): marketing home, Features, Pricing, About, Contact, Privacy and Terms (marked draft pending legal review), Login and Register (interface only), app shell with a Dashboard empty state, `error.tsx`/`global-error.tsx`/`not-found`, robots and sitemap, unlisted dev component gallery.
- **Design system:** tokens in `packages/design-tokens` (light and dark designed separately, WCAG contrast tested), Newsreader + Inter, core components (button, input, field, select, dialog, popover, date picker, toaster, table, tabs, card, status badge, alert, skeleton, empty state, `Money`, `MoneyInput`).
- **`packages/domain`:** money (Decimal-backed `Money`, four named rounding policies, largest-remainder `allocate`, deterministic `formatMoney`, `parseMoneyInput`) and dates (strict ISO dates with integer calendar maths, fiscal years from a year-end or from explicit ranges, month/quarter periods, corporation-timezone dates with an injected clock). Import ban (React, Next, Supabase, `apps/*`) enforced by ESLint.
- Nothing on screen pretends to work: sidebar lists only Dashboard; no search, notifications, period selector or profile; corporation switcher is an inert "No corporation yet" label; login and register validate, then state that accounts are not available and nothing was sent; Pricing and Contact publish no prices, emails or forms.

## Verified (commands run in this session; all exit 0)

| Check | Result |
|---|---|
| `pnpm verify` (format, typecheck, lint, test, build) | pass |
| Unit tests | domain 71, design-tokens 55, web components 6, validation 3, api-client 2 |
| `pnpm test:e2e` against a production build | 95 pass: axe (WCAG 2.0/2.1/2.2 A and AA tags) on all 11 routes in light and dark; keyboard and focus tests; 66 screenshots |
| pgTAP via `supabase test db` (local Docker, after moving this project's ports to 544xx because 54322 was taken by another project's container) | 1 test, pass |
| Expo spike (D-46) | Metro bundles `domain` and `validation` under pnpm 12; not run on device |
| Dev gallery guard | 404 without `ENABLE_DEV_GALLERY=1` (checked manually with `curl` on a server started without the flag) |

Screenshots in `apps/web/test-results/screens/` (git-ignored; re-create with `pnpm test:e2e`). I looked at: home desktop light, home mobile dark, dashboard desktop dark, dashboard tablet light, gallery desktop light and dark, register mobile light. **The other 59 captures were generated but not individually reviewed** (including Features, Pricing, About, Contact, Privacy, Terms, Login at all widths; dashboard mobile; drawers open; dialog and date-picker popovers open).

## Not done / not verified

- **CI has not run on GitHub.** The workflow is written but untested there (the `database` job and `pnpm/action-setup` use are unverified). Push has not been made unless the hand-off says otherwise.
- Manual screen-reader pass (VoiceOver/NVDA) not done. axe does not cover everything.
- Date-picker popover, select list, toast and the tablet/mobile drawers were exercised by keyboard tests or code only, not visually reviewed open.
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

## Next step

Owner: open the app (`pnpm dev`; look at `/`, `/dashboard`, `/login`, `/dev/components` in both themes), read the hand-off, and either accept Phase 1 or list changes. Then start Phase 2a in a new session. Phase 2a is stop gate 2 (cross-tenant test results) and needs the owner's approval before any Supabase cloud project is created.
