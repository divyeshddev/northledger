# apps/mobile (placeholder)

The Expo (React Native) app is built in **Phase 9**. Nothing lives here yet, on purpose.

When it arrives it will:

- import `@northledger/domain`, `@northledger/validation`, `@northledger/api-client` and `@northledger/design-tokens` from `packages/` (all are plain TypeScript with no React, Next.js or Supabase imports in `domain`/`validation`);
- call only the versioned `/api/v1` API with the user's access token;
- never contain the Supabase secret key.

See `docs/mobile/MOBILE-STRATEGY.md`. The pnpm + Metro resolution of `workspace:*` packages has **not** been tested yet (an Expo spike is recorded as outstanding in `docs/architecture/DECISIONS.md`).
