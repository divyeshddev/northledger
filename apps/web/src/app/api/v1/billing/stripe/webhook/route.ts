import { withPublic } from '@/server/api/guards';
import { ApiProblem, problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { stripeGateway } from '@/server/billing/gateway';
import { handleStripeWebhook } from '@/server/billing/sync';
import { workflow } from '@/server/services/workflows';

export const dynamic = 'force-dynamic';

/**
 * Stripe webhook. Public by necessity, authenticated by the signature over the RAW body (read as text, never parsed first).
 * A forged or unsigned request gets 400 and writes nothing. Any failure after verification answers 5xx so Stripe retries;
 * events we do not handle, or have already processed, are acknowledged with 200.
 */
export const POST = withPublic('stripe-webhook', async (request) => {
  const raw = await request.text();
  const result = await handleStripeWebhook(
    stripeGateway(),
    workflow,
    raw,
    request.headers.get('stripe-signature'),
  ).catch((e: unknown) => {
    throw e instanceof ApiProblem ? e : problems.internal();
  });
  return json({ received: true, outcome: result.outcome });
});
