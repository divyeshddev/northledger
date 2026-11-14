# PHASE 9 — NATIVE iOS AND ANDROID APPS

Paste into a new Claude Code session. Requires: Phase 8 complete, and the web product in use by real users.

---

Read `CLAUDE.md`, `STATUS.md` and `docs/mobile/MOBILE-STRATEGY.md`. From `docs/PRODUCT-SPEC.md` read Part 37.

## Before you start

- Apple Developer and Google Play developer accounts are owner stop gates. Tell me what to enrol in and what you need from me.
- **Verify the current Apple App Store and Google Play rules** on: subscriptions bought outside the app, linking to a website for purchase, account deletion requirements, sign-in requirements, privacy disclosures and data-safety forms, and any testing requirements for new developer accounts. These rules change. Use the official pages, record the URLs and dates in `docs/mobile/STORE-POLICIES.md`, and tell me what they mean for us before building anything billing-related.

## Scope

The mobile app is a companion to the web app, focused on what a phone does better. It is not a full copy of the web app in version one.

**Version one**

- Sign in with email, Google and Sign in with Apple. Biometric unlock. Tokens in secure device storage.
- Workspace and corporation switcher.
- Dashboard summary.
- **Receipt capture:** camera, edge crop, attach to a new or existing expense, quick categorization.
- **Expense entry.**
- **Mileage:** manual trip entry, and GPS trip tracking with clear start and stop, background permission requested only when needed and explained in plain language.
- **Time entry.**
- Invoices: view, status, send reminder, record payment.
- Push notifications for the reminders from Phase 7.
- Offline queue for expenses, receipts, trips and time entries, synced with idempotency keys when back online. Conflicts are shown to the user, never silently resolved.
- In-app account deletion entry point, as the stores require.

**Not in version one**

Reports beyond the dashboard, payroll, dividends, GST/HST filing, settings beyond the basics, any purchase flow. Existing subscribers sign in. How new users subscribe depends on the store-policy findings above and my decision.

## Build

- `apps/mobile` in the monorepo with Expo and TypeScript, using `packages/domain`, `packages/validation` and `packages/api-client` unchanged.
- The NorthLedger design tokens translated to native, with light and dark themes.
- No business logic reimplemented in the app. If something is missing from the API, add it to the API.
- No secrets in the bundle. Only public keys.
- Local data encrypted at rest and wiped on sign-out.
- Crash and error reporting.
- Build and release pipeline for internal testing builds on both platforms.

## Tests

- Unit tests for the offline queue and sync logic, including retries, duplicates and conflicts.
- Component tests for the main screens.
- End-to-end runs of: sign in, capture receipt, create expense offline, reconnect and sync, record a trip, add time.
- A security review of token storage, deep links and file handling.
- Accessibility checks with the platform screen readers and large text sizes.

## Advisor checkpoints

- Fable reviews the offline and sync design and the mobile security model before the queue is built.
- Fable review before declaring the phase complete.

## Finish — OWNER STOP GATE

Update `STATUS.md`. Hand-off report with internal test builds for both platforms, the store-policy summary, and a checklist of what the store listings need (screenshots, privacy details, descriptions, support URL). **Do not submit to either store.** Stop.
