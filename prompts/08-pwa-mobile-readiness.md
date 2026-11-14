# PHASE 8 — PWA AND MOBILE READINESS

Paste into a new Claude Code session. Requires: Phase 7 complete.

---

Read `CLAUDE.md`, `STATUS.md` and `docs/mobile/MOBILE-STRATEGY.md`. From `docs/PRODUCT-SPEC.md` read Parts 19.3 and 37.

## Goal

The web app is excellent on a phone, installable, and the API is proven complete enough for a native app to be built on it without touching the backend.

## Build

**Mobile web experience**

- Every screen reviewed and fixed at phone width: navigation, tables adapted to cards or priority columns, forms, dialogs, charts.
- Touch targets, safe areas, keyboard behaviour on forms, numeric keypads for money inputs.
- Receipt upload from the phone camera or photo library in as few taps as possible.
- Quick actions: add expense, add time, add trip.

**PWA**

- Manifest, icons, installability, using a currently maintained approach for the Next.js version in use.
- Caching for the application shell and static assets only. Financial data is not cached indiscriminately. Signing out clears anything stored.
- Clear offline states. No silent failures.

**API completeness audit**

- Produce a table of every user-facing capability in the web app against the `/api/v1` endpoint that provides it. Close every gap. Anything that exists only in a server action or server component is a defect.
- Generate and publish an API description (OpenAPI or equivalent) and the typed client in `packages/api-client`.
- Token-based authentication verified from a non-browser client.
- Pagination, filtering and incremental-sync parameters on list endpoints, so a mobile app can sync efficiently.
- Idempotency keys on create endpoints, so an offline queue can retry safely.
- A signed upload flow for receipts that works from a native client.
- Register device tokens for push notifications (storage and API only).

**Domain package check**

- Prove `packages/domain` and `packages/validation` have no web-only dependencies by running their tests in a plain Node environment and importing them from a minimal Expo scratch project.

## Tests

- Contract tests for every API endpoint against its published description.
- An end-to-end script that performs the core journey (sign in, create expense with receipt, create time entry, create invoice, record payment, read dashboard) using only the API and no browser.
- Playwright mobile-viewport runs of the main workflows.
- Lighthouse-style checks for performance, accessibility and installability on key pages.

## Advisor checkpoints

- Fable reviews the API audit table and the sync and idempotency design.
- Fable review before declaring the phase complete.

## Exit criteria

- The API-only journey passes in CI.
- The capability-to-endpoint table has no gaps.

## Finish

Update `STATUS.md` and `MOBILE-STRATEGY.md`. Hand-off report. Stop.
