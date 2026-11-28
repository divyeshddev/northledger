# apps/mobile: the NorthLedger companion app (Expo)

A phone companion to the web app, version 1 scope: sign in (email and password), biometric unlock, corporation switcher, **receipt capture**, **expense drafts**, **time entry**, and an **offline queue** that sends them later. Reports, payroll, GST/HST filing and settings stay on the web. Everything captured becomes a **draft**; posting is done on the web.

## How it is built

- Uses `@northledger/api-client` (typed, from the OpenAPI document), `@northledger/validation` (the same Zod schemas as the web forms), `@northledger/design-tokens` (light and dark). **No business logic is reimplemented**; amounts stay decimal strings.
- Only the public API and the publishable key. The app never holds the Supabase secret key.
- Session and offline queue are **encrypted at rest** (AES key in the device keychain, ciphertext in AsyncStorage) and wiped on sign-out.
- `src/queue/` is plain TypeScript (no React Native) and is unit-tested: stable Idempotency-Keys per step, resume after a lost reply, backoff, conflicts shown not hidden, ordering, discard.

## Run it

```
cp .env.example .env     # EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm --filter @northledger/mobile start
```

Checks: `pnpm --filter @northledger/mobile typecheck`, `lint`, `test`. CI also bundles the app for Android (`expo export`).

## Not built yet (honest list)

See `docs/mobile/MOBILE-STRATEGY.md` section 8.
