import 'server-only';
import Stripe from 'stripe';
import { problems } from '../api/problem';
import { stripeSecretKey, stripeWebhookSecret } from './config';

/**
 * Everything the app needs from Stripe, behind one interface. The real implementation wraps the official SDK; tests inject a
 * fake. Event payloads are used only to ROUTE (which subscription, which customer): subscription state always comes from
 * `retrieveSubscription`, never from the event body (docs/billing/BILLING.md "Webhooks").
 */
export interface StripeEventLite {
  id: string;
  type: string;
  subscriptionId: string | null;
  customerId: string | null;
}
export interface SubscriptionSnapshot {
  id: string;
  customerId: string;
  status: string;
  priceId: string | null;
  /** Seconds since the epoch, as Stripe reports them. */
  currentPeriodEnd: number | null;
  trialEnd: number | null;
  cancelAtPeriodEnd: boolean;
  metadataWorkspaceId: string | null;
}
export interface StripeGateway {
  /** Verifies the signature over the RAW body and returns a routing summary. Throws `SignatureError` when it does not verify. */
  verifyEvent(rawBody: string, signature: string | null): StripeEventLite;
  retrieveSubscription(id: string): Promise<SubscriptionSnapshot>;
  createCustomer(input: {
    workspaceId: string;
    email: string | null;
    name: string;
  }): Promise<string>;
  createCheckoutSession(input: {
    customerId: string;
    priceId: string;
    workspaceId: string;
    successUrl: string;
    cancelUrl: string;
    trialDays: number;
  }): Promise<string>;
  createPortalSession(input: { customerId: string; returnUrl: string }): Promise<string>;
  /** Stop (or resume) renewal at the end of the paid period. Reversible: used while a workspace deletion is in its grace period. */
  setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<void>;
  /** Cancel now. Used only immediately before a workspace is erased. */
  cancelSubscription(subscriptionId: string): Promise<void>;
}

export class SignatureError extends Error {
  constructor() {
    super('The webhook signature did not verify.');
    this.name = 'SignatureError';
  }
}

const idOf = (v: unknown): string | null =>
  typeof v === 'string'
    ? v
    : v && typeof v === 'object' && 'id' in v
      ? String((v as { id: unknown }).id)
      : null;

/** Which subscription a verified event is about, across the event shapes we handle. */
export function routeEvent(event: {
  id: string;
  type: string;
  data: { object: unknown };
}): StripeEventLite {
  const o = (event.data.object ?? {}) as Record<string, unknown>;
  let subscriptionId: string | null = null;
  if (event.type.startsWith('customer.subscription.')) subscriptionId = idOf(o.id);
  else if (event.type === 'checkout.session.completed') subscriptionId = idOf(o.subscription);
  else if (event.type.startsWith('invoice.')) {
    const parent = (o.parent ?? {}) as { subscription_details?: { subscription?: unknown } };
    subscriptionId = idOf(parent.subscription_details?.subscription) ?? idOf(o.subscription);
  }
  return { id: event.id, type: event.type, subscriptionId, customerId: idOf(o.customer) };
}

export function stripeGateway(): StripeGateway {
  const key = stripeSecretKey();
  const secret = stripeWebhookSecret();
  if (!key) throw problems.unavailable();
  // 5 s timeout and no automatic retries: Stripe retries the webhook itself, and a slow call must not pile up requests.
  const stripe = new Stripe(key, { timeout: 5000, maxNetworkRetries: 0 });
  return {
    verifyEvent(rawBody, signature) {
      if (!secret) throw problems.unavailable();
      if (!signature) throw new SignatureError();
      try {
        return routeEvent(stripe.webhooks.constructEvent(rawBody, signature, secret));
      } catch {
        throw new SignatureError();
      }
    },
    async retrieveSubscription(id) {
      const s = await stripe.subscriptions.retrieve(id);
      const item = s.items.data[0];
      return {
        id: s.id,
        customerId: idOf(s.customer) ?? '',
        status: s.status,
        priceId: item?.price?.id ?? null,
        currentPeriodEnd: item?.current_period_end ?? null,
        trialEnd: s.trial_end ?? null,
        cancelAtPeriodEnd: s.cancel_at_period_end,
        metadataWorkspaceId: s.metadata?.workspace_id ?? null,
      };
    },
    async createCustomer({ workspaceId, email, name }) {
      const c = await stripe.customers.create({
        name,
        ...(email ? { email } : {}),
        metadata: { workspace_id: workspaceId },
      });
      return c.id;
    },
    async createCheckoutSession(i) {
      const s = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: i.customerId,
        line_items: [{ price: i.priceId, quantity: 1 }],
        success_url: i.successUrl,
        cancel_url: i.cancelUrl,
        client_reference_id: i.workspaceId,
        subscription_data: {
          metadata: { workspace_id: i.workspaceId },
          ...(i.trialDays > 0 ? { trial_period_days: i.trialDays } : {}),
        },
      });
      if (!s.url) throw problems.unavailable();
      return s.url;
    },
    async createPortalSession(i) {
      const s = await stripe.billingPortal.sessions.create({
        customer: i.customerId,
        return_url: i.returnUrl,
      });
      return s.url;
    },
    async setCancelAtPeriodEnd(subscriptionId, cancel) {
      await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: cancel });
    },
    async cancelSubscription(subscriptionId) {
      await stripe.subscriptions.cancel(subscriptionId);
    },
  };
}
