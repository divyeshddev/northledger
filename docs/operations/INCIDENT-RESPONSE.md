# NorthLedger incident response

Status: **draft.** No on call rota, pager, status page or monitoring account exists. Until the owner sets those up, the first step in each section is "the owner is told by whatever channel they have".

## Severity

| Level | Meaning | Example | Target first response |
|---|---|---|---|
| S1 | Data exposed across tenants, data loss, or the service is down for everyone | A cross tenant read; failed restore needed | Immediately |
| S2 | A core workflow is broken for many users, or money figures are wrong | Posting fails; wrong GST total | Same day |
| S3 | A single user or a non core feature | One export fails | Two business days |

Targets are proposals for the owner to accept, not commitments made to customers.

## Steps for any incident

1. **Name an incident lead** (the owner until someone else is named) and open a note with times in UTC.
2. **Contain.** Cross tenant exposure: disable the affected route, or redeploy the previous version (no feature flag system exists). Leaked secret: rotate it (Runbook section 4). Never disable RLS to "fix" anything.
3. **Assess.** What data, which workspaces, since when. Sources: audit log (`audit.audit_logs`, visible to Owners in app and to staff only through support access), Vercel and Supabase logs, `ops.job_runs`.
4. **Fix** through a pull request, with a test that fails before the fix.
5. **Notify.** Affected workspace Owners get a plain language message: what happened, what data, what we did, what they should do. Legal obligations for breach notification (Canada's PIPEDA breach of security safeguards rules, and any provincial rules) have **not** been reviewed by counsel; do not skip notification waiting for that review, and get advice at once for any S1 involving personal information.
6. **Review** within five business days: cause, timeline, what would have caught it, actions with owners. File it under `docs/operations/postmortems/`.

## Specific cases

- **Suspected cross tenant read.** Treat as S1. Run `pnpm --filter web test:integration` and the pgTAP suite on the deployed commit. Preserve logs before changing anything.
- **Wrong ledger figure.** Do not edit posted rows (they are immutable). Correct by reversal or adjusting entry. If a rule is wrong, change the effective dated rule and record it in DECISIONS.
- **Stripe webhook failing.** Subscriptions keep their last state; the grace job does not lapse an account without an overdue record. Replay events from the Stripe dashboard (handler is idempotent).
- **Scheduled job failing.** `/admin` shows the error text. The lapse job is safe to rerun.
- **Lost owner access.** No break-glass exists (OQ-11). Do not hand out access without a decision from the owner and counsel.

## Contacts to fill in before launch

Owner and backup contact, hosting support paths, Stripe, legal counsel, CPA, privacy contact address. None are recorded yet.
