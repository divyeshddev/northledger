import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

export const POST = withTenant({ capability: 'invoice.write' }, async (_r, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  await workflow('mark_invoice_sent', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: id,
  });
  return json({ id });
});
