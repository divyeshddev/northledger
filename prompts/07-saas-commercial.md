# PHASE 7 — SAAS COMMERCIAL FEATURES

Paste into a new Claude Code session. Requires: Phase 6 complete.

---

Read `CLAUDE.md` and `STATUS.md`. From `docs/PRODUCT-SPEC.md` read Parts 17, 20, 21, 22.6, 36 and 38.

## Before you start

Stripe, the email provider and the production domain are owner stop gates. Tell me exactly what to create and which keys to supply. Build against test mode until I confirm.

## Build

**Subscriptions and entitlements**

- Plans and entitlements defined in one central place. Features check entitlements through one function, on the server.
- Stripe Checkout, customer portal, monthly and annual plans, trials, renewals, failed payments, cancellation, downgrade behaviour.
- Webhooks with signature verification and idempotent handling. Subscription state is synchronized from Stripe, never trusted from the browser.
- Accountant seats are free and do not count against plan limits.
- Tax on NorthLedger's own subscriptions: evaluate the current Stripe tax tooling for Canadian GST/HST and document the choice. Do not go live without the owner confirming their own registration position.
- Subscriptions are purchased on the web. Do not build in-app purchase flows in this phase.
- What happens to data when a subscription lapses: read-only access and export remain available. Document the policy.

**Tasks and reminders**

- Tasks with the fields in Part 17, an agenda view, and links to clients and contracts.
- The scheduler chosen in Phase 0, running: recurring invoice drafts, invoice-overdue reminders, contract renewal reminders, GST/HST and payroll remittance reminders. Each job is idempotent, logged and visible in the admin panel.

**Notifications and email**

- In-app notifications and transactional email (invitations, reminders, invoice emails when the owner sends one). Per-user preferences. Unsubscribe handling consistent with Canadian anti-spam rules.

**Data import**

- CSV import for clients, expenses and invoices with column mapping, a validation preview, and nothing posted until the user confirms. Each import is one reversible batch.

**Privacy operations**

- Full data export for a workspace.
- Account and workspace deletion workflow that respects the retention policy: explain to the user what is kept, for how long and why.

**Platform administration**

- An internal admin area, separate from tenant roles: tenant list, subscription state, job runs, error overview.
- Support access to a tenant only through a time-limited, audited grant. Every support access is visible to the workspace owner.

**Marketing site**

- Finish Features and Pricing with real screenshots of the real product. SEO basics, performance, analytics that respect privacy.

## Tests

- Webhook tests: replayed events, out-of-order events, forged signatures.
- Entitlement tests: a plan limit cannot be bypassed by calling the API directly.
- Scheduler tests: running a job twice does not create duplicates.
- Import tests: bad rows are reported, nothing partial is committed, a batch can be reversed.
- Support access tests: no access without a grant; grants expire; access is logged.
- Playwright: trial sign-up through to paid subscription in Stripe test mode; invite Bookkeeper, Accountant and Viewer and verify restrictions.

## Advisor checkpoints

- Fable reviews the billing state machine and the support-access design.
- Fable review before declaring the phase complete.

## Finish — OWNER STOP GATE

Update `STATUS.md`. Hand-off report including what I must do before Stripe goes live. **Do not switch Stripe to live mode.** Stop.
