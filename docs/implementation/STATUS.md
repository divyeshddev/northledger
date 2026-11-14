# NorthLedger — Status

**Phase 1 accepted by the owner on 2026-11-14** and merged to `main` (PR #1, `9c7b45e`). **Phase 2a accepted by the owner on 2026-11-14** (gate 2 passed). The owner replied "Accepted" to the hand-off without answering the individual decisions in "Owner decisions needed" below (D-59 (1), (2), (7), the MFA-enrolment hole, OQ-3, signed-URL policy, staging project, Google client); they stay open and are carried forward, not assumed approved. The branch is not yet merged to `main`.

**Last updated:** 2026-11-14 · **Phase:** 2a (Authentication and tenant security) · **Branch:** `phase-2a-auth-tenant-security` · **State:** built and verified locally; **OWNER STOP GATE 2** (cross-tenant results). Phase 2b has not started. **GitHub Actions run 43609774977 on the pushed branch: `verify`, `database` (pgTAP, types drift, all integration tests) and `e2e` all success.** Branch pushed for CI only; no PR opened.

## Owner decisions in force (carried from Phase 0; still true)

- **Repository:** local git on `main` + private GitHub repo `divyeshddev/northledger`; one branch per phase.
- **OQ-1** Canada region, free plan "wherever possible" (backups/PITR are Pro+ only; production plan decided before launch). **OQ-4/OQ-5** Sentry and Resend in the US (disclosed). **OQ-8** no CPA yet (gated features stay recordkeeping-only). **OQ-12** home hard-drive backup now, NAS later. **OQ-23** no new Accountant powers; every export and key screen carries "you are responsible for your filings; consult a certified CPA; NorthLedger facilitates and does not replace one" (implemented in the marketing footer and About page).
- **OQ-6 / D-7** period locks: unlock and relock; unlocking never un-files a GST/HST return (OQ-24). **OQ-13/OQ-25** Phase 2 is split into **2a (security/tenancy, owner gate)** and **2b (ledger primitives, owner gate)**; `prompts/02` = 2a, `prompts/02b-ledger-primitives.md`, `prompts/04` updated. **OQ-21** postponed: foreign-currency screens, asset-sale postings. **OQ-15** Phase 1 tool installs approved (done: pnpm, Playwright Chromium, Supabase CLI as a devDependency; Expo CLI used through the throwaway spike only). **OQ-26** home-drive backup is on the lawyer-review list.

## What exists now (Phase 2a)

- **Database** (`supabase/migrations/`, 8 files): profiles, workspaces, members, corporations, `corporation_members` (effective access), invitations, entitlements, notifications, documents, append-only partitioned audit log, platform staff and support grants (tables plus owner approve/revoke), rate limits, `ref.role_capabilities` seeded from the TypeScript matrix, table classes, the Data API guard pattern, a private `documents` bucket with a tenant-aware read policy. RLS on every table; definer functions owned by the non-bypass role `nl_definer`; default privileges revoked. Deployed truth: `docs/security/RLS-POLICIES.md`.
- **API** (`apps/web/src/app/api/v1`, 19 routes): guards `withPublic/withUser/withWorkspace/withTenant`, tenant resolution (404 for ids that are not yours), role checks, shared Zod schemas, error format, Postgres-backed rate limits, CSRF check for cookie sessions, document upload/finalize/download, audit-log read.
- **Web**: real register, confirm-by-email, login (password, magic link, TOTP step), forgot/reset password, logout, onboarding, app shell with corporation switcher, team page (members, invitations, roles), security page (TOTP enrolment), invitation acceptance, responsibility notice. CSP with per-request nonce and security headers.
- **Permission matrix** in one place: `packages/domain/src/permissions/matrix.ts`.

## Verified (all exit 0 on 2026-11-14, local Supabase stack, PostgreSQL 17.11)

| Check | Result |
|---|---|
| `pnpm verify` (format, typecheck, lint, unit, build) | pass (domain 82, validation 9, web 20, design-tokens 55, api-client 2) |
| `pnpm exec supabase db reset` then `pnpm test:db` (pgTAP) | 8 files, **323 assertions pass** on a fresh database |
| `pnpm check:db-types` | generated types match the schema |
| `pnpm test:integration` | **48 HTTP tests** (Auth, PostgREST, Storage, Realtime, real TOTP, cross-tenant, removed member with a pre-removal token, matrix drift) + **21 API handler tests** pass |
| `pnpm build` + `pnpm check:bundle` | no secret key material in 31 client files; the scan fails on a planted secret (checked) |
| `pnpm test:e2e` | **145 pass** (3 consecutive local runs, and in CI minus screenshots): 7 real sign-in flows (password login, logout and redirect, sign-in audited, password reset by email from Mailpit, magic link, reused link, TOTP enrolment in the UI and TOTP step at login), axe (WCAG 2.2 A/AA) on public, signed-in and onboarding pages in both themes, mobile width, overlays, keyboard, CSP header and no CSP console violations |
| Spikes 1 to 8 | run; results in DECISIONS D-50 to D-57 |
| Browser pane | registered, confirmed by email, onboarded, viewed dashboard, team and security (QR renders under the CSP) at desktop, and mobile light |

Screenshots: 108 in `apps/web/test-results/screens/` (git-ignored). I opened 8 distinct ones in this phase (onboarding mobile, team desktop, app drawer, plus the live pages above); the rest were not individually viewed.

## Not done / not verified

- CI ran the E2E job's first attempt red on a real keyboard-accessibility defect (scrollable members table), fixed in the next commit; the CI run above is the green one.
- **Nothing was run against a hosted Supabase project** (stop gate 4): hosted function ownership, exposed schemas, asymmetric JWT keys and Auth settings are unverified. Google OAuth is config-ready and untested. See `docs/security/SECURITY-LIMITATIONS.md`.
- No Phase 2b work: no ledger, fiscal periods or posting functions. The guard pattern is proven on throw-away tables only. Ledger `EXPLAIN` is deferred to 2b.
- Email delivery of invitations (Phase 7); document download audit; staff support request path; malware scanning.
- Concurrency tests for racing membership changes; a manual screen-reader pass.
- The pgTAP suite first ran during development before the second Fable consultation (stated in FABLE-REVIEWS Review 7); everything was re-run after the fixes.

## Owner decisions needed

1. Confirm D-59 (1) no per-corporation lower role, (2) only all-corporation Owners/Admins manage the team, (7) MFA required to transfer ownership or close a workspace, and decide how to close the hole that a password-only session can enrol MFA and pass the gate (SECURITY-LIMITATIONS 17).
2. OQ-3 Viewer visibility (conservative default shipped).
3. Google OAuth client, and approval to create a Supabase staging project in `ca-central-1` to verify the hosted items above.
4. Storage signed URLs: keep the read policy (members can mint long-lived URLs for files they may read) or drop it and mint only server-side (D-54).

- **Carried from Phase 1 and still true:** nothing has been validated by a CPA or a lawyer (OQ-8, OQ-7, OQ-26); GST/HST rounding is a placeholder (D-47) and tax rules are untouched; brand name, domain, trademark and font licence text unchecked (OQ-16); the PDF (`@react-pdf/renderer`) and OpenAPI/client-generator spikes were not done (D-45); no Sentry, Vercel or Stripe resource exists; Expo was bundled but never run on a device (D-46); no manual screen-reader pass; the outstanding owner questions in `OPEN-QUESTIONS.md` remain.

## Known defects / caveats

- ESLint 10 plugin caveat (D-39); TypeScript 6.0.3 (D-38); Corepack shims in `~/.local/bin` (D-40).
- Every page is now dynamically rendered (nonce CSP, D-58), so marketing pages lose static prerendering.
- Local clocks: the Docker VM runs about 0.4 s ahead of the host (found by a test; the audit route no longer uses the app clock as an upper bound).
- pgTAP is most meaningful on a freshly reset database; integration runs leave data behind (the suites tolerate it).

## Side effects on this machine (disclosed)

All Phase 1 items still apply. Phase 2a additionally: started the Colima VM (`colima start`); pulled more Supabase images (auth, storage, realtime, mailpit, postgres-meta); started the NorthLedger local stack on ports 544xx (still running); created local Supabase users and data in that stack; wrote git-ignored `apps/web/.env.local` with the local demo keys; ran `pkill -f "next start"` and `pkill -f "next dev -p 3001"` (my own servers only); the other project's (`project-athlete`) containers were left running. No cloud project, domain or paid resource was created.

## Next step

Owner: read the hand-off report and `docs/security/SECURITY-LIMITATIONS.md`, then accept Phase 2a or list changes. Phase 2b (`prompts/02b-ledger-primitives.md`) starts in a new session after that, and only then any financial feature.
