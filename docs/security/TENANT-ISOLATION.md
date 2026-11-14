# NorthLedger — Tenant Isolation

**Status: Phase 0 draft v0.2, implemented and tested in Phase 2a** (see `RLS-POLICIES.md`, `SECURITY-LIMITATIONS.md`, DECISIONS D-50 to D-61). Policies and the permission matrix are in `RLS-POLICIES.md`; tables in `docs/database/SCHEMA.md`.

**What 2a tests, by attack row below:** 1–5, 9–11, 14–16, 18–20, 25 and 27 are covered by pgTAP and HTTP tests (storage rows 6–8 by the storage integration suite; row 12–13 by the invitation tests; row 24 by the Realtime test). Rows 17 (exports), 19 (ledger), 21–23 (webhooks, jobs), 26 (support reads) and 28 (lapsed export) concern code that does not exist yet and are **not** covered.

## 1. Model

- **Tenant boundary = corporation** (isolated financial records); **billing/membership boundary = workspace**. Every tenant row names both, and the database rejects a mismatch (composite FK to `corporations(workspace_id,id)`).
- Authority comes only from `corporation_members` (server-maintained). Not from: JWT custom claims, `user_metadata`/`app_metadata`, profile email, request headers, URL, cookies, or any client-supplied ID.
- Client-supplied `workspace_id`/`corporation_id`/`X-Corporation-Id` are *requests*. The server accepts them only if a matching `corporation_members` row exists for `getClaims().sub`; otherwise 404 (not 403) to avoid ID enumeration.

## 2. Server-side tenant resolution (API pipeline)

1. `proxy.ts` refreshes the Supabase session cookie (web) and calls `getClaims()`. API routes re-verify on every request (no trust in proxy alone; documented Next.js proxy limitations mean it is not the sole gate).
2. `withTenant(handler, { capability })` wrapper: verifies JWT (`getClaims`; bearer for mobile), reads the requested corporation, probes `corporation_members` through the user-scoped client (RLS applies), checks capability via the shared matrix, binds `{userId, workspaceId, corporationId, role}` to the request context, rejects if absent.
3. The user-scoped Supabase client (user JWT forwarded) performs data access. RLS is the second, independent line of defence.
4. Privileged client (secret key) only in: `server/ledger/poster`, job runners, webhook handlers, signed-URL issuers, platform admin/support RPCs. The poster re-verifies in SQL that `p_actor_user_id` holds the required capability in `p_corporation_id` and that the source document belongs to that corporation, so an application bug cannot post into another tenant.
5. CI test "no route skips tenant resolution": enumerates `app/api/v1/**/route.ts` exports; fails unless wrapped by `withTenant` or listed in `PUBLIC_ROUTE_ALLOWLIST` (auth callbacks, webhooks with signature verification, health). Webhook and job routes have their own wrappers (`withWebhookSignature`, `withJobAuth`), also checked by the test.

**Additions from Fable Review 1.** (M5) Cookie-authenticated mutating requests are checked for a same-origin `Origin`/`Sec-Fetch-Site` header in `withTenant`; bearer-token requests are exempt. (H1) Two actor models are separated by schema (`public` = `auth.uid()`; `workflow` = `service_role` + actor parameter). (C1) The Data API is treated as a hostile client: financial source tables accept drafts only; see RLS-POLICIES §1.4. (M10) Moving a corporation between workspaces is **not supported** in the MVP (it would re-key every tenant row and every ledger entry's `workspace_id`); the supported path is export and re-import (OPEN-QUESTIONS OQ-10).

## 3. Platform staff and support access

- Staff are in `platform.platform_staff`, authenticate with MFA (aal2 enforced), and have **no tenant policies** — a staff JWT reads zero tenant rows through the Data API.
- Support access: staff request; **the workspace Owner approves** in-product (or pre-authorizes a standing "allow support" toggle that still creates an expiring grant); grant has `scope`, `reason`, `expires_at ≤ 8 h`, is revocable by the owner at any time and shown on the owner's Security page.
- Reads go only through `support.*` definer RPCs that (a) verify a live grant for that exact workspace, (b) limit to the granted scope, (c) write `audit_logs` with `actor_kind='staff'`, visible to the owner. No write RPCs for tenant financial data exist; corrections are performed by the customer or an Accountant.
- Fable M8: staff are never workspace members; every `platform.*` and `support.*` function checks aal2 and the `platform_staff` row internally. If an owner is locked out and cannot approve a grant, the break-glass path (identity verification by the operator, time-limited, audited) is an owner/legal decision — OPEN-QUESTIONS OQ-11.
- Admin UI is the `(admin)` route group in the web app, gated by a `platform_staff` check and an IP/SSO policy configured at the platform level; it never receives the user-scoped tenant client for arbitrary tenants. A separate deployable (`apps/admin`) is the stricter alternative recorded in DECISIONS.md D-18, to be settled after review.

## 4. Cross-tenant attack scenarios and blocks

| # | Attack | Block | Test |
|---|---|---|---|
| 1 | Guess/enumerate another corporation's invoice ID in REST | RLS `corporation_id = any ((select private.corporations_with(...)))` plus an explicit `corporation_id` predicate in every API query returns no rows; API returns 404 | pgTAP + API test |
| 2 | Submit `corporation_id` of another tenant on insert | RLS `WITH CHECK` fails | pgTAP |
| 3 | Insert child (line, allocation, link row) referencing a parent in another corporation | Composite FK `(corporation_id, parent_id)` | pgTAP per child table |
| 4 | Change `corporation_id`/`workspace_id` on update to move a row | Trigger rejects changes; RLS `WITH CHECK` | pgTAP |
| 5 | Mass-assign `workspace_id` ≠ corporation's workspace | BEFORE INSERT trigger overwrite + composite FK | pgTAP |
| 6 | Read another tenant's file by guessing storage path | Storage SELECT policy requires a `documents` row whose corporation is in the caller's set; path random; 404 | integration |
| 7 | Upload into another tenant's folder | No client INSERT policy; signed upload URL issued only for caller-authorized path | integration |
| 8 | Reuse/forge a signed download URL | Short TTL, bound to one path; URLs are not stored/logged; revocation = rotate? (accepted residual risk within TTL) | doc |
| 9 | Removed member keeps access via cached JWT/session | RLS reads live `corporation_members`; removal deletes rows in same transaction; sessions still valid but see nothing | pgTAP "removed member" |
| 10 | Role escalation (bookkeeper → admin via update to membership tables) | No DML privileges on access tables for `authenticated`; definer functions check actor role | pgTAP |
| 11 | Admin invites an Owner/Admin | `invite_member` role-ceiling check | pgTAP |
| 12 | Invitation token theft/replay/guess | 256-bit random token, SHA-256 stored, single-use, expiry ≤ 7 days, verified-email match, rate limit, constant-time compare; accepted invitations cannot be re-accepted | pgTAP + API |
| 13 | Invitation to email A accepted by account B | Verified email must match, else owner-approval path | API test |
| 14 | RPC/definer function runs with caller-controlled `search_path` or skips checks | All definer functions: `search_path=''`, schema-qualified, explicit actor/capability check; catalog test forbids definer functions callable by `anon`/`authenticated` unless listed in an allowlist | pgTAP catalog test |
| 15 | View leaks rows (owner-bypass) | Views are `security_invoker`; catalog test | pgTAP |
| 16 | PostgREST resource embedding exposes related tenant tables | Embedded resources are subject to their own RLS; composite FKs mean joins cannot cross corporations | API test |
| 17 | Export of another tenant's data (CSV/PDF/year-end package) | Export jobs take `corporation_id` only from the verified request context; generator queries run on the user-scoped client; file stored under that corporation's prefix; signed URL | integration |
| 18 | Accountant with many workspaces confuses context (acts in A with B's ID) | Every request re-validates the pair (user, corporation); UI sends one active corporation; no cross-workspace endpoints | API test |
| 19 | Ledger tampering via direct DML or trigger bypass | No grants; immutability triggers; only definer poster; `ALTER TABLE … DISABLE TRIGGER` requires owner (not any app role) | pgTAP |
| 20 | Service-role/secret key leakage to client or mobile bundle | Server-only env var without `NEXT_PUBLIC_`; lint rule + CI secret scan; bundle scan test for `sb_secret_`; mobile uses only publishable key | CI |
| 21 | Webhook forgery (Stripe) | Signature verification, timestamp tolerance, event-id idempotency | integration |
| 22 | Job endpoint called externally | HMAC/`CRON_SECRET`-style bearer, constant-time compare; no tenant data returned | integration |
| 23 | CSV formula injection in exports | Cells starting `= + - @ \t \r` are prefixed with `'` in CSV exports | unit |
| 24 | Realtime subscription to another tenant's changes | Tables with sensitive data not in the realtime publication; RLS on those that are | integration |
| 25 | Audit log tampering | Append-only triggers + revoked privileges; partition detach restricted to platform role | pgTAP |
| 26 | Support staff reading data silently | Grant-gated RPCs only; audit visible to owner | pgTAP + API |
| 27 | IDOR via idempotency key reuse across users | `api_idempotency` unique on `(user_id, corporation_id, route, key)` + request hash; offline retries rely on `client_request_id` | API test |
| 28 | Subscription lapse used to lock owner out of export | Entitlement check allows read + export in lapsed state (product rule) | API test |

## 5. Residual risks (stated, not hidden)

- JWT remains valid until expiry after removal, but confers no tenant authority; PII in already-downloaded files cannot be recalled.
- A compromised owner account or compromised server module holding the secret key is outside RLS protection; mitigated by MFA enforcement for owners/accountants, minimal privileged modules, and audit.
- Signed URL sharing within its TTL cannot be prevented.
- **Storage objects are not in Supabase database backups or PITR** (docs, source-checked 2026-11-13: "Database backups do not include objects you store via the Storage API"). Receipts and contracts need their own backup: a scheduled copy of the `documents` bucket to a second private bucket/provider in Canada, keyed by `sha256` in the `documents` table, with a restore test in Phase 10 (cost = owner decision, OPEN-QUESTIONS OQ-12).
- `getClaims()` with symmetric JWT signing hits the Auth server on each call, with asymmetric keys it verifies locally (Supabase docs, 2026-11-13). The **local** stack signs with ES256 (tested); which signing keys a **hosted** project uses by default is still UNVERIFIED and must be confirmed at project creation (D-56).
