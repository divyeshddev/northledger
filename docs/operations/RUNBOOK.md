# NorthLedger operations runbook

Status: **draft written before any production environment exists.** Nothing here has been rehearsed against a hosted project. Each procedure says what it needs and whether it has ever been run. Steps that need an account or a credential are the owner's (stop gates 3 and 4 in CLAUDE.md).

## 1. What runs where

| Part | Where | Notes |
|---|---|---|
| Web app and `/api/v1` | Next.js on Vercel (not created) | Server only code holds the Supabase secret key. |
| Database, Auth, Storage | Supabase (not created; Canada region, OQ-1) | Migrations in `supabase/migrations`, applied with `supabase db push`. Order matters: a migration must sort after every applied one. |
| Scheduled jobs | pg_cron inside the database | Registered through `private.register_cron_job`; a no-op where the extension is missing. Runs are rows in `ops.job_runs`, shown on `/admin`. |
| Billing | Stripe (test mode only so far) | Live mode needs the owner. Webhook handler is idempotent. |
| Mobile | Expo app in `apps/mobile` | Store accounts not created. |

## 2. Routine checks (daily once live)

1. `/admin` Scheduled jobs: no failed runs in the last 50. The lapse job runs hourly at minute 23.
2. Vercel deployment is the one expected; error rate normal (provider dashboard).
3. Supabase dashboard: database CPU and disk, Auth error rate, last backup time.
4. Stripe dashboard: no webhook endpoint in a failing state.

## 3. Deploying

Needs: CI green on the commit, owner approval for the first production deployment (gate 3).

1. Merge to `main` only through a pull request with CI green.
2. Apply migrations to staging first, run `pnpm --filter web test:integration` against staging, then production. A destructive migration on any non-local database is gate 5.
3. Deploy the web app after the migration finishes. Migrations are written to be compatible with the previous app version for one deploy.
4. Smoke test: sign in, open the dashboard, open `/admin` as staff, read `/api/v1/health`.
5. Roll back the app by promoting the previous Vercel deployment. **Database migrations have no automatic down path;** a bad migration is fixed forward with a new migration, or by restore (section 5).

Never run: `supabase db reset` against a hosted project; seed data in production (seed is development only).

## 4. Secrets and rotation

Names only are in `.env.example`. The service secret key and Stripe keys exist only as hosted environment variables.

- Rotate on: staff departure, suspected leak, or a calendar reminder (suggest every 6 months).
- Order: create the new key, set it in Vercel, redeploy, confirm, revoke the old key.
- If a secret reached git: treat as leaked, rotate first, then remove from history.

## 5. Backup and restore

**Never performed.** No hosted project exists, so no backup has been taken and no restore has been tested (SECURITY-LIMITATIONS item 3). This must be done before real customer data (launch checklist, Blocking).

Facts to confirm on the hosted plan before relying on them: backup frequency and retention, whether point in time recovery is available and what it costs (it is a paid add-on on some plans, so it needs the owner's approval), and that Storage objects are not in database backups (OQ-12; files need their own copy).

Restore drill to run once, on a staging project, and record the result here:
1. Take a backup of staging with seed data. 2. Restore into a new project. 3. Run the integration suite and compare row counts for `ledger.journal_entries` and `public.documents`. 4. Record date, duration, and any gap. Until recorded, state in every report: "restore not verified".

## 6. Data requests

- Customer export: the workspace Owner uses Settings, Export data. Staff do not run exports on behalf of a customer.
- Deletion: the Owner requests it under Settings, Delete workspace; erasure runs after the retention date and removes stored files first. Retention length is not signed off (CPA review, OQ-30).
- Support looks inside a workspace only with the Owner's time limited approval, metadata only (Support access). Break-glass for a locked out Owner is not decided (OQ-11); until it is, staff cannot recover such an account.

## 7. Known gaps

See `docs/security/SECURITY-LIMITATIONS.md` and `docs/implementation/LAUNCH-READINESS-REPORT.md`.
