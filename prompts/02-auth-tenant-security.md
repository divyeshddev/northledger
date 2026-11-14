# PHASE 2a — AUTHENTICATION AND TENANT SECURITY

> **Phase 2 is split (owner decision 2026-11-13, OQ-13).** This prompt is **Phase 2a: security and tenancy only. Do not build the ledger here.** The ledger foundation is **Phase 2b** (`prompts/02b-ledger-primitives.md`) and has its own owner gate. Where this prompt and `docs/implementation/ROADMAP.md` or the Phase 0 documents differ, the Phase 0 documents (as updated after the owner's decisions and Fable Review 4) win.

Paste into a new Claude Code session. Requires: Phase 1 complete.

---

Read `CLAUDE.md`, `docs/implementation/STATUS.md`, `docs/implementation/ROADMAP.md` (Phase 2a row), `docs/architecture/ARCHITECTURE.md`, `docs/architecture/FABLE-REVIEWS.md` (Reviews 1 and 4), `docs/security/TENANT-ISOLATION.md`, `docs/security/RLS-POLICIES.md` and `docs/database/SCHEMA.md` (sections 1, 1.1, 3, 7, 10). From `docs/PRODUCT-SPEC.md` read Parts 6, 7.1, 18 (identity and workspace tables, audit, invitations), 22 and 36.

This is the phase the whole product's trustworthiness rests on. Take the time to do it properly.

## Before you start

You will need a Supabase project in the Canada (Central) region `ca-central-1`; fall back to a US region only if I tell you Canada is unavailable. The owner prefers the free plan wherever possible, but backups/PITR are documented for Pro and above only, so the free plan is for development and staging, not real customer data. Creating a project is an owner stop gate. Ask me, tell me exactly what to create or approve, and use a local Supabase instance for development in the meantime.

## First: the named spikes (write the result of each in DECISIONS.md before relying on it)

Each must be proven against a real database (local Supabase), not assumed: (1) the Data API exposed-schema setting and a CI check that the live list equals `SCHEMA.md` §1.1; (2) `EXPLAIN` of the five hottest list queries with the `= any((select private.corporations_with(...)))` policy shape; (3) which role owns `SECURITY DEFINER` functions, whether it bypasses RLS, and whether a dedicated owner role that the guard triggers can test with `current_user` is possible on Supabase (fallback in `ACCOUNTING-MODEL.md` §5); (4) `auth.uid()` inside a definer function called with the secret key; (5) signed upload URLs versus storage RLS, and `createSignedUploadUrl` behaviour; (6) Realtime and RLS behaviour; (7) whether new projects use asymmetric JWT signing keys; (8) default function privileges in every schema.

## Build

Scope is **tenancy and security only**. The ledger tables, `post_entry`, fiscal periods and the `workflow` posting functions are Phase 2b.

- Supabase integration using the currently supported SSR approach.
- Authentication: email and password or magic link, Google OAuth, email verification, password reset, secure logout, session handling, MFA enrolment. Design so Sign in with Apple can be added for the mobile app.
- Migrations for: profiles, workspaces, workspace members, corporations, corporation-level access, invitations (hashed single-use token with expiry), audit log (append-only), platform staff and support access grants.
- Roles: Owner, Admin, Bookkeeper, Accountant, Viewer. Implement the permission matrix from the architecture documents in one place, used by both the API and the UI.
- RLS on every table, with supporting indexes. Helper functions that check membership must be safe against search-path and privilege mistakes.
- Server-side tenant resolution: one function the whole API uses to turn "this user, this requested corporation" into an authorized context or a refusal.
- The API skeleton (`/api/v1`): authentication, tenant resolution, role check, validation with shared schemas, consistent error format, rate limiting.
- Private storage buckets with tenant-aware policies, server-side type and size validation, and signed download URLs.
- Workspace creation, workspace switching, corporation creation, team invitations, role changes, member removal.
- Audit logging for sign-in events, invitations, role changes, membership changes and corporation settings.
- Security headers and a Content Security Policy.
- Entitlements table and the shared `private.workspace_entitled` predicate (everything free for now). The Data API guard pattern for draftable and workflow-only tables, with its `ref.table_classes` tagging and catalog test, applied to the tables that exist in this phase.
- The in-product responsibility notice component ("you are responsible for your own filings and verification with the government; take advice from a certified CPA; NorthLedger facilitates the process and does not replace a CPA"), ready for later phases.

## Tests (mandatory, not optional)

Using at least two independent users in two workspaces, through real authenticated requests and not through the UI alone:

- User A cannot read, insert, update or delete any of User B's rows in any table.
- Guessing or swapping record IDs, workspace IDs or corporation IDs fails.
- Storage path manipulation fails. Signed URLs cannot be minted for another tenant's file.
- A Viewer cannot write. A Bookkeeper cannot change roles or settings. An Admin cannot transfer ownership or delete the workspace. An Accountant cannot manage the team or billing.
- A removed member loses access immediately, including to existing sessions' data.
- An expired, reused or tampered invitation token fails.
- A user in two workspaces sees only the selected one's data.
- No API route returns data without passing tenant resolution. Add a test that fails if a new route skips it.
- The service-role (secret) key does not appear in any client bundle. Add an automated check.
- The Data API cannot be used to bypass a workflow: with a member's own JWT, inserting or updating a draftable table into a non-draft state, or writing a workflow-only table, fails (tested on whichever tables exist so far, with the catalog test ready for later phases).
- Catalog tests: RLS enabled on every table; no function callable by `anon`/`authenticated` outside the allowlist; no function with an actor parameter executable by `authenticated`; default EXECUTE revoked in every schema.
- Corporation-scoped members (Admin, Accountant, Bookkeeper limited to one corporation) cannot read audit rows, notifications or invitations of another corporation.

Write these as pgTAP tests and integration tests that run in CI.

## Advisor checkpoints

- Fable reviews the final migrations and every RLS policy before you run the security tests.
- Fable reviews the test results and looks for untested attack paths before the phase is declared complete.

## Exit criteria

- All cross-tenant and role tests pass in CI.
- `docs/security/RLS-POLICIES.md` matches what is actually deployed.
- A written list of known security limitations exists, even if short.

## Finish — OWNER STOP GATE

Update `STATUS.md`. Give me a security hand-off report: what was tested, the results, what Fable found and how you resolved it, and what is still untested. **Stop and wait for my approval.** Phase 2b (ledger foundation, `prompts/02b-ledger-primitives.md`) is next and has its own gate; no financial feature or workflow is built before both gates pass.
