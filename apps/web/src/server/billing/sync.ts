import 'server-only';
import { planForPriceId } from './config';
import { SignatureError, type StripeGateway, type SubscriptionSnapshot } from './gateway';
import { ApiProblem, problems } from '../api/problem';

/** The subscription-related Stripe events we act on. Anything else is acknowledged and ignored. */
export const HANDLED_EVENTS: ReadonlySet<string> = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'customer.subscription.trial_will_end',
  'invoice.paid',
  'invoice.payment_failed',
  'invoice.payment_action_required',
]);

export type WebhookOutcome =
  | 'applied'
  | 'duplicate'
  | 'superseded'
  | 'ignored_event'
  | 'ignored_unknown_customer'
  | 'rejected_mismatch';

/** Calls a workflow.* function. Injected so tests can run the whole flow without a database. */
export type WorkflowCall = <T = unknown>(fn: string, args: Record<string, unknown>) => Promise<T>;

const iso = (epochSeconds: number | null): string | null =>
  epochSeconds === null ? null : new Date(epochSeconds * 1000).toISOString();

/**
 * Handles one webhook delivery. Order matters (docs/billing/BILLING.md):
 *  1. verify the signature on the raw body (a forged request changes nothing, answer 400);
 *  2. skip events we do not handle and events already processed;
 *  3. find the workspace from OUR customer mapping (the event only routes);
 *  4. claim the sync (serialises per subscription, issues a token), then fetch the subscription from Stripe, holding no lock;
 *  5. cross-check the fetched subscription against the mapping, map price to plan;
 *  6. complete: the database applies it only if the token is still the newest, records the event, audits, one transaction.
 * Anything unexpected throws, the route answers 5xx and Stripe retries. Nothing is marked processed before it is applied.
 */
export async function handleStripeWebhook(
  gateway: StripeGateway,
  call: WorkflowCall,
  rawBody: string,
  signature: string | null,
): Promise<{ outcome: WebhookOutcome }> {
  let event;
  try {
    event = gateway.verifyEvent(rawBody, signature);
  } catch (e) {
    if (e instanceof SignatureError)
      throw new ApiProblem(400, 'invalid_signature', 'The webhook signature is not valid.');
    throw e;
  }
  if (!HANDLED_EVENTS.has(event.type) || !event.subscriptionId || !event.customerId)
    return { outcome: 'ignored_event' };

  if (await call<boolean>('stripe_event_processed', { p_event_id: event.id }))
    return { outcome: 'duplicate' };

  const workspaceId = await call<string | null>('stripe_customer_workspace', {
    p_stripe_customer_id: event.customerId,
  });
  if (!workspaceId) {
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'stripe event for unmapped customer',
        eventId: event.id,
      }),
    );
    return { outcome: 'ignored_unknown_customer' };
  }

  const token = await call<string>('claim_subscription_sync', {
    p_stripe_subscription_id: event.subscriptionId,
    p_workspace_id: workspaceId,
  });
  const snap: SubscriptionSnapshot = await gateway.retrieveSubscription(event.subscriptionId);

  if (
    snap.id !== event.subscriptionId ||
    snap.customerId !== event.customerId ||
    (snap.metadataWorkspaceId !== null && snap.metadataWorkspaceId !== workspaceId)
  ) {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'stripe subscription does not match customer mapping',
        eventId: event.id,
      }),
    );
    return { outcome: 'rejected_mismatch' };
  }
  const sold = snap.priceId ? planForPriceId(snap.priceId) : null;
  if (!sold) throw problems.internal(); // a price we do not know: configuration error, retry after it is fixed

  const result = await call<'applied' | 'duplicate' | 'superseded'>('complete_subscription_sync', {
    p_event_id: event.id,
    p_event_type: event.type,
    p_token: token,
    p_stripe_subscription_id: snap.id,
    p_stripe_status: snap.status,
    p_price_id: snap.priceId,
    p_plan_key: sold.plan,
    p_billing_interval: sold.interval,
    p_current_period_end: iso(snap.currentPeriodEnd),
    p_trial_end: iso(snap.trialEnd),
    p_cancel_at_period_end: snap.cancelAtPeriodEnd,
  });
  return { outcome: result };
}
