# Launch readiness report

Date: 2026-11-29. Status: **not ready to launch.** This is a draft prepared with no spend: it records what is built, what has evidence, and what only the owner, a CPA or a lawyer can close. It claims no compliance, certification or CRA approval.

## Built and merged (with CI evidence)

Phases 1 to 6 (foundation, tenant security, ledger, core business, invoicing and expenses, payroll records, dividends, GST/HST, reporting), billing against Stripe test mode, tasks and scheduler, PWA, data export, CSV client import, support access and admin, workspace closing and deletion, scheduled job record, a first Expo mobile slice. CI runs type check, lint, unit, pgTAP, integration, build, bundle check, e2e with axe, and (new) Lighthouse on public pages.

## Blocking (do not put real customer data in before these)

| # | Item | Owner of the action |
|---|---|---|
| B1 | Create hosted Supabase (Canada region) with a plan that has **documented backups**. Free plan backups are not documented (OQ-1); a paid plan is a spend decision | Divyesh |
| B2 | Perform and record one **backup restore**. Never done; no backup exists | Divyesh with Claude |
| B3 | Run the full pgTAP and integration suites against **hosted staging**; verify hosted Auth settings (password length, email confirmation, MFA), JWT keys, exposed schemas (SECURITY-LIMITATIONS 1) | Claude, after B1 |
| B4 | Lawyer review of Terms, Privacy, retention and deletion wording; breach notification duties (LEGAL-REVIEW-CHECKLIST) | Divyesh (engage counsel) |
| B5 | CPA review of group A in CPA-REVIEW-CHECKLIST, including six year retention (OQ-30). Until then every figure is labelled an estimate or recordkeeping only, and the Quick Method estimate stays off | Divyesh (engage CPA) |
| B6 | Break-glass decision for a locked out Owner (OQ-11) | Divyesh with counsel |
| B7 | Error monitoring and alerting account (Sentry US, disclosed exception, OQ-4) and transactional email provider (Resend, OQ-5), with scrubbing verified | Divyesh to create accounts; Claude to wire |
| B8 | First production deployment approval (stop gate 3) | Divyesh |

## Before charging

- Stripe live mode, products and prices, tax on our own fee, refund policy; Stripe webhook tested against live endpoint.
- Production domain, DNS, email sending domain (SPF, DKIM).
- Plan limits and entitlements checked against the pricing page.
- Customer facing support mailbox and response targets accepted.
- Accountant feedback from the beta.

## Can follow after launch

- minimatch advisory in the Expo build tooling (pnpm audit, moderate, no runtime path inspected).
- Per IP limits on unauthenticated routes and the Data API (SECURITY-LIMITATIONS 10, 18).
- Audit coverage for downloads, failed sign ins, password and MFA changes (limitation 11).
- Other importers beyond clients; other jurisdictions beyond Ontario.
- Native store submissions (store accounts and fees: owner).
- Email notification delivery (waits on B7; in-app only until then).
- Dedicated penetration test by an outside professional (cost: owner decision).

## Evidence summary for this report

- Local, run 2026-11-29: type check, lint, unit tests (56) and prettier on the admin slice; production build; Lighthouse on 7 public pages (accessibility 1.0, best practices 0.96, SEO 1.0 except Terms and Privacy at 0.63 because they are deliberately noindex while drafts; performance 1.0, run on a laptop class machine, not a user device).
- CI only (not run locally): pgTAP, integration, e2e. Results are on the pull requests. The Lighthouse step ran in CI on PR 23 (head 98412bc) over the same 7 pages and its assertions passed.
- **Not performed:** backup restore, hosted verification, outside security review, CPA validation, legal review, browser inspection of the newest admin pages, load testing.
- See `docs/security/ASVS-L1-SELF-REVIEW.md` for the self-review and its searches.
