# PHASE 2 — AUTHENTICATION AND TENANT SECURITY

Paste into a new Claude Code session. Requires: Phase 1 complete.

---

Read `CLAUDE.md`, `STATUS.md`, `docs/security/TENANT-ISOLATION.md`, `docs/security/RLS-POLICIES.md` and `docs/database/SCHEMA.md`. From `docs/PRODUCT-SPEC.md` read Parts 6, 7.1, 18 (identity and workspace tables, audit, invitations), 22 and 36.

This is the phase the whole product's trustworthiness rests on. Take the time to do it properly.

## Before you start

You will need a Supabase project in a Canadian region. Creating one is an owner stop gate. Ask me, tell me exactly what to create or approve, and use a local Supabase instance for development in the meantime.

## Build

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
- The service-role key does not appear in any client bundle. Add an automated check.

Write these as pgTAP tests and integration tests that run in CI.

## Advisor checkpoints

- Fable reviews the final migrations and every RLS policy before you run the security tests.
- Fable reviews the test results and looks for untested attack paths before the phase is declared complete.

## Exit criteria

- All cross-tenant and role tests pass in CI.
- `docs/security/RLS-POLICIES.md` matches what is actually deployed.
- A written list of known security limitations exists, even if short.

## Finish — OWNER STOP GATE

Update `STATUS.md`. Give me a security hand-off report: what was tested, the results, what Fable found and how you resolved it, and what is still untested. **Stop and wait for my approval before any financial feature is built.**
