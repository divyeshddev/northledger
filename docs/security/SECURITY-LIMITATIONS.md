# NorthLedger — Known security limitations (Phase 2a)

Short, honest, and kept current. Each item says what is **not** protected, why, and what closes it. Nothing here has been reviewed by an outside security professional, and nothing here is a claim of compliance or certification.

## Not yet verified (needs a hosted project: stop gate 4)

1. **Everything was run on the local Supabase stack** (PostgreSQL 17.11, Supabase CLI 3.1.0). Hosted behaviour is **unverified** for: creating and owning functions by `nl_definer`/`nl_workflow`; the exposed-schema setting (`public, workflow`); asymmetric JWT signing keys (local uses ES256; hosted default unknown); Auth settings (email confirmation, password length, MFA) which the local `config.toml` does not set for a hosted project; Storage and Realtime versions. The same suites should be run against a staging project before any real data (Phase 10 gate).
2. **Google OAuth is built config-ready and untested** (no OAuth client exists). Sign in with Apple is design-ready only.
3. **No backup or restore has been tested.** Storage objects are not in database backups (D-23, OQ-12).

## Design limits we accept (and why)

4. **A member can mint long-lived signed download URLs** for files they may read, directly through Storage with their own token (spike, D-54). Equivalent to downloading and sharing the file; the 120 s limit applies only to URLs from our API. Tighter option: drop the storage SELECT policy and mint only server-side.
5. **The JWT stays valid until it expires after a member is removed**, but confers no authority: every query reads live `corporation_members`, so a removed member's next request returns nothing (tested with a pre-removal token). Files already downloaded cannot be recalled.
6. **The `nl_definer` role's policy is `USING (true)`.** It gives least-privilege grants and a testable identity, not row isolation: every definer function must authorize in its own body (each does; each is covered by an isolation test).
7. **Invitation tokens are visible to the inviter.** The inviter (an Owner or Admin) receives the token once to deliver it, because email delivery (Resend, Phase 7) does not exist yet. Acceptance still requires the invited address to be the invitee's **verified** sign-in email, and the inviter's authority is re-checked at acceptance. A mismatched-email acceptance path with owner approval is not built (it is refused).
8. **`style-src 'unsafe-inline'`** in the CSP (D-58): style injection cannot run script, and exfiltration is limited to this origin and Supabase, but it is weaker than a nonce-only style policy.
9. **No malware scanning** of uploads (spec 22.3 "where appropriate"); type, size and magic-byte checks only. A PDF can still contain active content.
10. **Rate limits are per user and per action only.** There is no per-IP limit on unauthenticated routes: Supabase Auth's own limits protect sign-in, sign-up and reset; our `/api/v1` routes all require a verified user (except `health`).
11. **Audit coverage in 2a:** sign-in and sign-out (when the client reports them), workspace, corporation, invitation, membership, role, scope, ownership and support-grant changes, document upload start/finish. **Not audited yet:** document downloads, failed sign-ins (Supabase Auth keeps its own log), password changes and MFA changes (the events exist in `workflow.log_auth_event` but the web app does not report them yet), exports (none exist).
12. **Platform staff and support access:** only the tables and the owner's approve/revoke exist. There is no staff request path, no `support.*` read functions and no admin panel (Phase 7); the break-glass process for a locked-out owner is undecided (OQ-11).
13. **The audit-log view scans every partition without a date bound**, so the API always bounds it (90 days). Partition creation is a function the scheduler must call (Phase 7); until then partitions exist through 2028-01 and later rows land in the default partition.
14. **The ledger and every financial table do not exist.** Ledger isolation, immutability and posting guards are Phase 2b; the draft-only guard pattern is proven on throw-away tables only.
15. **Viewer visibility (OQ-3) is unanswered.** The conservative default is shipped: a Viewer reads corporations and documents marked non-sensitive, and nothing else. Every new document defaults to sensitive.
16. **Corporation-scoped members cannot manage the team** (D-59 (2)); an owner who wants a scoped Admin to invite people within one corporation will find that unsupported.

17. **The MFA gate is delayed, not closed.** `transfer_ownership` and `close_workspace` need an `aal2` session **and** an account whose verified authenticators are all older than 24 hours, measured from each one's first successful verification (D-62; migration 9). A thief with only the password can no longer enrol an authenticator and pass at once, nor sign out and back in to pass (both tested over HTTP with real TOTP). The thief can still enrol and **wait a day**; that only fails if the account holder notices. Supabase Auth emails the holder when an authenticator is added ("A new verification method was added to your account", proven through Mailpit), but nothing in the product alerts them in-app and the email depends on the hosted project having the same setting enabled (unverified). A newly enrolled Owner must also wait 24 hours before these two actions work. The 24 hours is a policy value in one SQL function.
18. **API rate limits do not cover the Data API.** Every user-callable `public.*` function is also reachable at `/rest/v1/rpc/…` with a user's own token, where the invite, accept and upload budgets do not apply (only Supabase's platform limits and the database's own checks do). The 429 test proves the `/api/v1` routes only. Moving the limiter into the functions themselves is a Phase 7 hardening item.
19. **Logging out or changing a password does not revoke an access token already issued.** `getClaims()` verifies the signature locally, so a stolen access token works until it expires (at most one hour; tested). Signing out does revoke the refresh token (tested), and a removed member's token carries no tenant authority.
20. **A closed workspace cannot be reopened** by anyone in the product (the close route is live; reopening is a platform operation that does not exist yet). Records are never deleted by closing.

## Untested attack paths (as far as we know)

- Concurrent role changes and removals racing each other (single-statement and row-locked, but no concurrency test yet).
- A hostile `Origin`/`Host` combination behind a real reverse proxy (tested with constructed headers only).
- Large-volume behaviour of `corporations_with` beyond 600 corporations per user and of audit queries beyond one month of data.
- Email-change flow (`double_confirm_changes` is on locally; the in-app flow and its audit are not built).
- Timing differences between "unknown" and "invalid" invitation tokens (one generic message; not measured).
21. **Workspace erasure is the one sanctioned way to remove ledger rows.** `workflow.erase_workspace` (postgres-owned, service-role only) sets a transaction-local flag that every DELETE trigger honours only for the row's own workspace and only when running as postgres; and only for a deletion that is due, past its retention date and with its files already deleted (D-150, D-151). Stored files and Stripe subscriptions are handled by the server before it runs; a bug there could leave files orphaned.
