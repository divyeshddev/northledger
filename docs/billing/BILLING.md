# Billing design and what the owner must set up (Phase 7, first slice)

Status: **slice 2 built (2026-11-28): subscription sync, webhook, Checkout and portal routes, plan enforcement. Nothing has run against Stripe, even in test mode** (no key exists). Verified: the installed SDK's types (stripe 23.1.0: `current_period_end` is on the subscription item, not the subscription), the signature check against the SDK's own test-header generator, and the flow with a fake gateway. **Not verified: Stripe's current online documentation, the live shape of every event, Checkout and portal behaviour.** Check those in test mode before relying on them (CLAUDE.md §10.9).

### Slice 2 as built
- Routes: `POST /api/v1/billing/stripe/webhook` (public, signature-verified), `GET /api/v1/workspaces/{id}/billing`, `POST .../billing/checkout`, `POST .../billing/portal` (Owner only, `billing.manage`). Missing keys answer 503 "Billing is not set up yet".
- Environment variable names (values never in the repo): see `apps/web/.env.example` (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_BASE_URL`, `STRIPE_TRIAL_DAYS`, `STRIPE_PRICE_<PLAN>_<MONTHLY|ANNUAL>`).
- Events handled: `checkout.session.completed`, `customer.subscription.*`, `invoice.paid`, `invoice.payment_failed`, `invoice.payment_action_required`. Everything else is acknowledged and ignored.
- Decisions D-125 to D-131 in DECISIONS.md. The grace-period job is not scheduled yet (D-127).
- Plan limits are enforced on corporation create, invitation create and document upload (D-130). Other limits (for example features such as mileage) are not yet gated.

## What exists
- `packages/domain/src/billing/plans.ts`: the single definition of plans, limits and features, and the functions meant to decide what a workspace may do (**not yet called by any API or screen; wiring them in is unbuilt**) (`checkLimit`, `checkStorage`, `checkSeat`, `hasFeature`, `canWrite`, `canExport`, `countedSeats`, and `sanitizeOverrides` for untrusted override JSON). Limits are **provisional placeholders**; no price is defined anywhere. While the product is free every workspace is on `free`, which restricts nothing.
- Already in the database (Phase 2a): `workspace_entitlements (mode free|active|lapsed, plan_key, entitlements jsonb)`. A `lapsed` workspace is read-only at the database level (write capabilities are empty), so the rule holds even if application code is wrong.

## Policy: what happens when a subscription lapses
Read access stays available, and full export is **promised but not yet built** (workspace export is on the unbuilt list below). Creating and changing records stops. Nothing is deleted because a payment failed. Data is only removed through the deletion workflow, which states what is kept and for how long (to be built).

## State machine (planned)
`free` → (Checkout completed) → `active` → (payment fails, retries exhausted, or cancelled and period ended) → `lapsed` → (payment succeeds / resubscribe) → `active`.
- The browser never decides state. Only a verified Stripe webhook, handled on the server, changes `mode` and `plan_key`.
- Trial: an `active` subscription with a trial end date. What happens at the end of a trial with no payment method is a Stripe setting and is not assumed here (see the statuses below).
- Downgrade: allowed immediately for features; if current usage exceeds the new plan's limits, existing records stay and are readable, and only *adding* more is refused until usage is under the limit.

## Stripe statuses and the state machine (planned, unverified against Stripe's docs)
Stripe subscription statuses to map: `trialing`, `active`, `past_due`, `unpaid`, `incomplete`, `incomplete_expired`, `canceled`, `paused`. Proposed: `trialing` and `active` → `active`; `past_due` → stays `active` for a grace period (length to be decided by the owner), then `lapsed`; `unpaid`, `canceled`, `incomplete_expired`, `paused` → `lapsed`; `incomplete` → no change until the first payment succeeds (a workspace that never paid stays as it was). All of this mapping is a proposal, unverified against Stripe's docs. What happens at trial end without a payment method is a Stripe setting, not assumed here. Still to design: moving today's `free` workspaces onto a paid plan, and `lapsed` back to `free`.

## Webhooks (planned, unverified against Stripe's docs)
- Verify the signature on the raw body; a forged signature changes nothing.
- Record the event id **and** apply the state change in **one database transaction**. If applying fails, roll back the id and return a non-2xx response so Stripe retries; marking an event processed before it is applied would lose it.
- Do not rely on event order or timestamps. Re-fetching the subscription from Stripe on each event stops an old or replayed event moving state backwards, **but only if deliveries for one subscription are serialised**: otherwise delivery A can fetch an older state, delivery B fetch and commit a newer one, and A then commit the stale one. So, inside the transaction: first take a lock for that subscription (`pg_advisory_xact_lock` on a hash of the subscription id, or `select ... for update` on its `workspace_entitlements` row), **then** fetch from Stripe, then write the new state and record the event id, then commit.
- This design holds a database transaction and lock open across the Stripe API call, so the build needs a short Stripe timeout and a lock or statement timeout, or a slow Stripe response will pile up connections.
- Tests: replay, out-of-order, concurrent delivery for the same subscription, forged signature, failure mid-apply.

## Open owner decisions
- Not designed yet: the table that maps a Stripe customer and subscription id to a workspace, and the processed-events table.
- **Free seats (owner decision, 2026-11-18):** the `accountant` role is the free seat. Bookkeepers count against the members limit; an accountant who is also a bookkeeper uses the accountant role. This matches the code today (`countedSeats`). Free seats are unlimited, so an owner could invite staff as `accountant` to avoid the members limit, and the invitation rules for that role are not built. If "sometimes the user is the bookkeeper" was meant to make the bookkeeper role free too, the owner should say so and `countedSeats` changes.
- Length of the grace period for a failed payment.
- Who may write to `workspace_entitlements.entitlements`: nothing validates it today, so the module treats it as untrusted and `sanitizeOverrides` drops anything malformed (a bare `null` never means unlimited). Support grants will need an expiry.

## Tax on NorthLedger's own subscriptions
Not decided. To evaluate: Stripe's tax tooling for Canadian GST/HST, and the owner's own registration position. **Do not go live until the owner has confirmed that position with an accountant.**

## Not built in this slice
Stripe Checkout and portal, webhooks, the subscription sync, tasks and reminders, the scheduler, email, CSV import, workspace export and deletion, the platform admin area, time-limited support access, the marketing pages, and all the Phase 7 tests that need them.

## What the owner must create before the Stripe work can proceed (stop gate, CLAUDE.md §6.4)
Nothing has been created. When you are ready, in this order:
1. A **Stripe account** for the business (test mode is enough to build). Give me a **restricted test key** (`rk_test_…`) if possible, otherwise the test-mode secret key, plus the publishable key, through the environment file or the host's secret store, never in chat or the repository.
2. In test mode, create **Products and Prices** for each plan, monthly and annual, once the tiers and prices are decided (pricing is still a hypothesis).
3. The **production host and hosting project** (also a stop gate), then a **webhook endpoint** pointing at the deployed API; Stripe will show its **signing secret**, which goes into the host's secret store, never the repository.
4. Turn on the **customer portal** in Stripe's settings.
5. Decide, with an accountant, whether NorthLedger is registered for GST/HST and how it should charge it. Enabling Stripe's tax tooling may cost money: check before turning it on.
6. An **email provider** account and a **sending domain** for transactional email.
7. The **production domain**, before any live-mode work.
8. **Legal:** have a lawyer review the Terms of Service, Privacy Policy and disclaimers before anyone is charged (spec Part 38.4).
Live mode is never switched on without your explicit confirmation.
