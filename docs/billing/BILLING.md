# Billing design and what the owner must set up (Phase 7, first slice)

Status: **design plus the plan and entitlement module only. No Stripe code exists yet and nothing here has touched Stripe.** Statements about Stripe below are intentions to check against Stripe's current official documentation before building (CLAUDE.md §10.9); none has been verified yet.

## What exists
- `packages/domain/src/billing/plans.ts`: the single definition of plans, limits and features, and the only functions that decide what a workspace may do (`checkLimit`, `hasFeature`, `canWrite`, `canExport`, `countedSeats`). Limits are **provisional placeholders**; no price is defined anywhere. While the product is free every workspace is on `free`, which restricts nothing.
- Already in the database (Phase 2a): `workspace_entitlements (mode free|active|lapsed, plan_key, entitlements jsonb)`. A `lapsed` workspace is read-only at the database level (write capabilities are empty), so the rule holds even if application code is wrong.

## Policy: what happens when a subscription lapses
Read access and full export stay available. Creating and changing records stops. Nothing is deleted because a payment failed. Data is only removed through the deletion workflow, which states what is kept and for how long (to be built).

## State machine (planned)
`free` → (Checkout completed) → `active` → (payment fails, retries exhausted, or cancelled and period ended) → `lapsed` → (payment succeeds / resubscribe) → `active`.
- The browser never decides state. Only a verified Stripe webhook, handled on the server, changes `mode` and `plan_key`.
- Trial: an `active` subscription with a trial end date; reaching the end without a payment method moves to `lapsed`.
- Downgrade: allowed immediately for features; if current usage exceeds the new plan's limits, existing records stay and are readable, and only *adding* more is refused until usage is under the limit.

## Webhooks (planned)
Verify the signature on the raw body. Store each event id in a processed-events table before acting, so a replay does nothing. Ignore an event older than the last one applied for that subscription (out-of-order). Reject forged signatures with no state change. Tests: replay, out-of-order, forged.

## Tax on NorthLedger's own subscriptions
Not decided. To evaluate: Stripe's tax tooling for Canadian GST/HST, and the owner's own registration position. **Do not go live until the owner has confirmed that position with an accountant.**

## Not built in this slice
Stripe Checkout and portal, webhooks, the subscription sync, tasks and reminders, the scheduler, email, CSV import, workspace export and deletion, the platform admin area, time-limited support access, the marketing pages, and all the Phase 7 tests that need them.

## What the owner must create before the Stripe work can proceed (stop gate, CLAUDE.md §6.4)
Nothing has been created. When you are ready, in this order:
1. A **Stripe account** for the business (test mode is enough to build). Give me the **test-mode** secret key and publishable key only, through the environment file or the host's secret store, never in chat or the repository.
2. In test mode, create **Products and Prices** for each plan, monthly and annual, once the tiers and prices are decided (pricing is still a hypothesis).
3. A **webhook endpoint** pointing at the deployed API once a host exists; Stripe will show its **signing secret**.
4. Turn on the **customer portal** in Stripe's settings.
5. Decide, with an accountant, whether NorthLedger is registered for GST/HST and how it should charge it.
6. An **email provider** account and a **sending domain** for transactional email.
7. The **production domain**, before any live-mode work.
Live mode is never switched on without your explicit confirmation.
