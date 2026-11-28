import { withWorkspace } from '@/server/api/guards';
import { ApiProblem, problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { appBaseUrl } from '@/server/billing/config';
import { stripeGateway } from '@/server/billing/gateway';
import { workflow } from '@/server/services/workflows';

/** Opens Stripe's customer portal (change plan, payment method, cancel). Owner only; works while the workspace is read-only. */
export const POST = withWorkspace({ capability: 'billing.manage' }, async (_request, ctx) => {
  const base = appBaseUrl();
  if (!base) throw new ApiProblem(503, 'billing_not_configured', 'Billing is not set up yet.');
  const customerId = await workflow<string | null>('get_stripe_customer', {
    p_workspace_id: ctx.workspaceId,
  });
  if (!customerId) throw problems.conflict('There is no subscription to manage yet.');
  const url = await stripeGateway().createPortalSession({
    customerId,
    returnUrl: `${base}/settings/billing`,
  });
  return json({ url });
});
