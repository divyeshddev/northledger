# Security self-review against OWASP ASVS (Level 1 areas)

**This is a self-review by the builder. It is not a certification, an audit, or a penetration test, and no outside security professional has reviewed it.** Date: 2026-11-29. Commit: the one this file is merged in.

How to read it: **Evidenced** means a test or configuration in this repository exists that I can point to. **Partly** means a control exists with a stated gap. **Not done** means nothing exists or it cannot be checked without a hosted project. CI-only tests (pgTAP, integration, e2e) have not been rerun by me against a hosted environment.

| ASVS area | Status | Evidence or gap |
|---|---|---|
| V2 Authentication | Partly | Supabase Auth; local config sets 12 character minimum, email confirmation, secure password change (`supabase/config.toml`). Hosted Auth settings are **unverified** (SECURITY-LIMITATIONS 1). Google and Apple sign in untested. |
| V2 Multi-factor, sensitive actions | Evidenced, with a stated gap | `transfer_ownership`, `close_workspace` need aal2 and an authenticator older than 24 hours; tested over HTTP with real TOTP. A thief can enrol and wait a day (limitation 17). |
| V3 Session management | Partly | Sessions are Supabase's. An issued access token stays valid up to one hour after sign out or password change (limitation 19). |
| V4 Access control | Evidenced | RLS enabled and forced on tenant tables; composite foreign keys; pgTAP suites in `supabase/tests/database` (catalog allowlist test 010 fails if a function becomes callable unexpectedly); cross tenant tests in `docs/security/TENANT-ISOLATION.md` section 4. Authorization reads live membership, not user metadata. |
| V4 Staff access | Evidenced | Staff list and summary only; summary needs an Owner approved, time limited grant; every look audited (pgTAP 118). Break-glass undecided (OQ-11). |
| V5 Validation and encoding | Partly | Shared Zod schemas in `packages/validation` at every route; React escaping. No dedicated fuzzing. Magic byte checks on uploads; no malware scanning (limitation 9). |
| V6 Cryptography and secrets | Partly | Secret key is server only (`server-only` import; code search 2026-11-29 found it referenced only in server modules and tests). `.env.example` holds names only. Key rotation never exercised. |
| V7 Errors and logging | Partly | Problem responses hide SQL and stack traces by design. Audit log covers the listed events, not downloads or failed sign ins (limitation 11). No error monitoring account exists (Sentry, OQ-4). |
| V8 Data protection | Partly | Private buckets with short lived signed URLs from the API; members can mint longer ones directly (limitation 4). Backups never tested; no hosted environment. |
| V9 Communications | Partly | HSTS header set; TLS is the host's. Headers: nosniff, DENY framing, referrer policy, permissions policy, COOP (`apps/web/next.config.ts`). CSP has `style-src 'unsafe-inline'` (limitation 8). |
| V10 Malicious code | Not done | No dependency review beyond `pnpm audit`; no Dependabot (added in the Phase 10 prep PR if merged). |
| V11 Business logic | Evidenced | Ledger immutability, balanced entries, idempotent posting, period locks: pgTAP and integration suites. Rate limits per user and action on `/api/v1`; none per IP and none on the Data API (limitations 10, 18). |
| V12 Files | Partly | Type, size and magic byte checks; private storage. |
| V13 API | Evidenced | Versioned `/api/v1`; every route generated into `docs/api/openapi.json`; guards authenticate, resolve the tenant on the server, check role, validate input. Cross-site request checks in `apps/web/src/server/api/origin.ts`. |
| V14 Configuration | Partly | Migrations applied in CI to a fresh database each run; hosted configuration unverified. |

## Searches run 2026-11-29 (real results)

- `pnpm audit --prod`: **1 moderate** (minimatch, versions >=7.0.0 <11.0.1, advisory GHSA-g3hv-75wg-m249). The reported paths begin in `apps/mobile` through Expo build tooling (51 paths; I inspected the first three, not all). Not fixed. A pnpm override could move it; that needs a check that Expo still builds. Listed as Can follow.
- Disabled RLS in migrations (`disable row level security`, `no force`): **none found**.
- Service role or secret key references in `apps/web/src` and `packages`: found in server modules (`server/supabase/env.ts`, `server/services/workspace-deletion.ts` which imports `server-only`, `server/billing/config.ts`) and tests. `apps/mobile` has none. I did not trace every import chain to the client bundles; the build would fail on a `server-only` import from client code.
- `TODO`, `FIXME`, `HACK` in source: **none**.
- Float conversions on money in `packages/domain` and `apps/web/src`: one `Number(v.allocate ?? '0') > 0` in `invoice-detail.tsx` used only to decide whether the allocation field was filled; the amount sent is the string. Not a source of a financial figure.

## What an outside reviewer should test first

1. Cross tenant reads through `/rest/v1/rpc/…` with a user token (limitation 18). 2. The signed URL path (limitation 4). 3. Hosted Auth settings and JWT behaviour. 4. The workspace erasure function (limitation 21). 5. Staff access and the break-glass gap.
