import { checkoutSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { ApiProblem, problems } from '@/server/api/problem';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { appBaseUrl, priceIdFor, trialDays } from '@/server/billing/config';
import { stripeGateway } from '@/server/billing/gateway';
import { workflow } from '@/server/services/workflows';

/**
 * Starts a Stripe Checkout session for the owner. The price comes from OUR configuration for the plan and interval asked for
 * (never a price id from the browser). Nothing changes in the workspace here: only the verified webhook moves the plan.
 */
export const POST = withWorkspace(
  { capability: 'billing.manage', rate: RATES.invite, rateKey: 'billing' },
  async (request, ctx) => {
    const body = await parseJson(request, checkoutSchema);
    const priceId = priceIdFor(body.plan, body.interval);
    const base = appBaseUrl();
    if (!priceId || !base)
      throw new ApiProblem(503, 'billing_not_configured', 'Billing is not set up yet.');
    const gateway = stripeGateway();
    const live = await dbCall(
      ctx.supabase
        .from('subscriptions')
        .select('id')
        .eq('workspace_id', ctx.workspaceId)
        .in('stripe_status', ['trialing', 'active', 'past_due'])
        .limit(1),
    );
    if (live.length > 0)
      throw problems.conflict(
        'This workspace already has a subscription. Use Manage billing to change it.',
      );
    const ws = await dbCall(
      ctx.supabase.from('workspaces').select('name').eq('id', ctx.workspaceId).maybeSingle(),
    );
    let customerId = await workflow<string | null>('get_stripe_customer', {
      p_workspace_id: ctx.workspaceId,
    });
    if (!customerId) {
      const created = await gateway.createCustomer({
        workspaceId: ctx.workspaceId,
        email: ctx.email,
        name: ws?.name ?? 'NorthLedger workspace',
      });
      customerId = await workflow<string>('save_stripe_customer', {
        p_workspace_id: ctx.workspaceId,
        p_stripe_customer_id: created,
      });
    }
    const url = await gateway.createCheckoutSession({
      customerId,
      priceId,
      workspaceId: ctx.workspaceId,
      successUrl: `${base}/settings/billing?checkout=success`,
      cancelUrl: `${base}/settings/billing?checkout=cancelled`,
      trialDays: trialDays(),
    });
    return json({ url });
  },
);
