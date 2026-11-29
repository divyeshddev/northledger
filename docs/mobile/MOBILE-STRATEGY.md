# NorthLedger — Mobile Strategy

**Status: v0.3, updated in Phase 8 (the PWA and API-completeness work below is built; see the Phase 8 section). The Phase 0 text is kept; where Phase 8 differs it says so.** Goal: the Expo app (Phase 9) is built on what the web phases already produce, with no backend rework.

## 1. What makes it cheap (commitments in the architecture)

| Need | Where it is satisfied |
|---|---|
| Every capability reachable without the browser | `/api/v1` is the only product API; Server Actions are wrappers; Phase 8 audits completeness and ships an **API-only journey test** (no browser) |
| Shared logic | `packages/domain` (no React/Next/Supabase imports; lint-enforced), `packages/validation`, `packages/api-client` (generated from OpenAPI), `packages/design-tokens` (RN theme) |
| Auth the stores accept | Supabase Auth: email, Google, **Sign in with Apple** (spec 7.3). Native flow: `supabase.auth.signInWithIdToken({ provider: 'apple' \| 'google', token })` (Supabase docs source-checked 2026-11-13). `expo-apple-authentication` is **iOS/tvOS only**; Apple sign-in on Android/web uses the OAuth redirect flow (Services ID; client secret rotates every 6 months for OAuth, not for native-only). Google native library choice UNVERIFIED (Phase 9). |
| Secure token storage | Supabase's documented `LargeSecureStore` pattern (AES key in `expo-secure-store`, encrypted session in AsyncStorage) because SecureStore values were size-limited on some iOS releases; session wiped on sign-out. `expo-secure-store`'s `deleteItemAsync(key, options?)` — no value parameter. Biometric unlock via `requireAuthentication`. |
| Keys | App ships **only** the publishable key; never the secret key (CI bundle scan) |
| Sync-friendly API | keyset pagination; `updated_since` implemented as a per-corporation `change_seq` cursor with tombstones and parent bumps (SCHEMA §1); idempotency header **and** `client_request_id` on every creatable record so an offline queue can retry days later |
| Uploads from a phone | Server issues a signed upload URL after tenant+capability check (signature of `createSignedUploadUrl` to be spiked in Phase 2); client uploads directly; then registers the `documents` row with `client_request_id` and `sha256` |
| Money | decimal strings everywhere on the wire; the app uses the same `Money` from `packages/domain` |
| GPS trips | `mileage_logs.source`, coordinates and `has_business_purpose` columns exist from Phase 4; GPS trips need a purpose before counting; coordinates deleted after the trip is finalised |
| Notifications | server-generated notification rows + channel abstraction (in-app, email, later push via `device_tokens`; push provider chosen in Phase 9) |
| Conflicts | `row_version` optimistic concurrency; API returns 409 with current version; app shows a resolve screen |
| Account deletion entry point | privacy-request workflow exists server-side from Phase 7 (retention-aware: statutory records vs account closure) |

## 2. Version-one app scope (spec 37.2)

Receipt capture · GPS mileage · time entry · numbers glance + reminders. Reports, payroll, GST/HST filing, settings stay on web. Offline queue for expenses, receipts, trips, time entries: it creates **drafts only**; "period locked" is an explicit conflict outcome shown to the user.

## 3. PWA first (Phase 8)

Installable web app with camera capture, offline shell for the capture screens, and the same API. PWA library: maintained Next-16-compatible option selected and verified in Phase 8 (nothing chosen now). Web push support differs by platform; verify in Phase 8.

## 4. Store and billing policy

Default: subscriptions purchased on the web; apps are sign-in companions (spec 37.4, 21). **Apple and Google rules have not been looked up yet** — `docs/mobile/STORE-POLICIES.md` is a Phase 8 deliverable and a gate before any Phase 9 purchase-adjacent copy or link. Nothing in this document assumes what the stores permit.

## 5. Monorepo and build

pnpm + Turborepo; Expo SDK 58 (RN 0.88, React 19.3, Node ≥ 22.13; Expo changelog 2026-10-15). Expo's monorepo guide: SDK 52+ configures Metro automatically (remove manual `watchFolders` etc.); pnpm isolated installs supported from SDK 54 with `nodeLinker: hoisted` as fallback; duplicate React/RN versions break at runtime → `resolutions`. **Phase 1 spike:** an empty Expo app importing `packages/domain` and `packages/api-client` builds and runs before the monorepo layout is frozen. EAS Build/Submit accounts are owner actions (stop gate 4).

## 6. Risks

Offline double-posting (mitigated by `client_request_id`); stale `change_seq` cursors after restore; storage-policy behaviour of signed upload URLs (spike); store review of financial apps and of location use (policy lookup + plain-language permission copy); push provider data residency (decide in Phase 9; avoid financial content in push payloads).

## 7. Phase 8 outcome (what is built, what is not)

**Built.** Installable PWA (manifest, icons incl. maskable, shell-only service worker cleared on sign-out, offline page, install prompt, offline banner; D-8A-1). The API is described by a generated OpenAPI 3.1 document (`docs/api/openapi.json`, 178 operations) and a typed client (`packages/api-client`); the capability map (`docs/api/CAPABILITY-MAP.md`) shows every UI call is an API operation and no server action exists. Idempotency-Key on every POST, `updatedSince` sync on seven lists (D-8A-2, D-8A-3; `SYNC-AND-IDEMPOTENCY.md`), signed receipt upload verified from a non-browser client, device-token storage and API (D-8A-5), the core journey run through the typed client only (`api-journey.integration.test.ts`), and a static portability guard for `domain`, `validation` and `api-client`.

**Differences from the Phase 0 table above.** Sync is `updated_at` plus offset paging with no tombstones and no `change_seq` cursor (D-8A-2). Receipt upload uses the existing signed-upload documents flow (no new spike needed: it already worked from supabase-js outside the browser).

**Not done (honest list).** A real Expo scratch app importing the shared packages (a static guard exists; the real check belongs to Phase 9). Response schemas in the API description. Tombstones. Lighthouse runs (no Lighthouse is installed in CI; installability is asserted by the Playwright PWA spec instead, and that is **not** a Lighthouse score). Sending any push. `docs/mobile/STORE-POLICIES.md` (Phase 8 deliverable in section 4, still not written: Apple and Google rules have not been looked up). The explicit camera-capture button (phones already offer Camera, Photo Library and Files from the standard file input because the upload accepts images). Per-screen visual review at phone width beyond what the existing axe and mobile-width Playwright specs cover (no phone-width screenshots were viewed in this phase).

## 8. Phase 9 outcome (first slice of the Expo app)

**Built.** `apps/mobile` (Expo SDK 58, expo-router): email sign-in, biometric unlock, corporation switcher, dashboard summary (server-computed, read only), receipt capture (camera or photo library) attached to an expense **draft**, time entry, manual trip entry (a draft mileage log), and an offline queue with a "To send" screen (retry, discard, conflicts shown with the server's plain-language reason). The app imports `@northledger/api-client`, `validation` and `design-tokens`; it bundles for Android with the shared packages (this settles the Phase 1 pnpm and Metro spike: `expo export` runs in CI). Session and queue are encrypted at rest and wiped on sign-out. To make the API ready for it: delete tombstones (`GET .../sync/deletions`, D-9-1) and response schemas for the operations the app uses (D-9-2).

**Not done (honest list).** Not run on a device or simulator by me (no device here): only type check, lint, unit tests of the queue and an Android bundle export. No component or end-to-end tests of the screens, no screen-reader or large-text review. No Sign in with Apple or Google (email only). No GPS trip tracking (the app never asks for location), no invoice view or payment recording, no push (device registration endpoint exists, nothing sends). No crash reporting provider chosen. No internal-test build pipeline (EAS needs an owner account, a stop gate). `STORE-POLICIES.md` still not written: Apple and Google rules were not looked up. "Delete my account" opens the website's security settings, not an in-app flow. The sync side of the app (pulling lists with `updatedSince` and tombstones into a local store) is not built: the app is capture-only for now. Fable/Opus advisor review of the offline and security design was not requested.

**Phase 9b.** Tombstones now cover clients, contracts, documents and mileage logs as well (D-9-3). `STORE-POLICIES.md` is a checklist built from store pages found by search but **not read in full**, so every rule in it still has to be verified before a submission. The time, trip and expense forms are covered by unit tests of their pure builders (D-9-4); the screens are not rendered in any test, and there is still no run on a device.

**Phase 9c.** Screen tests now exist (D-9-5): sign-in, Home, time, trip, expense with receipt (camera allowed and refused) and the "To send" queue states. They do not replace a run on a real iOS or Android device, which is the owner's step. Erasing a workspace also clears its sync tombstones (D-9-6). `STORE-POLICIES.md` now opens with an explicit UNVERIFIED notice.
