import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall, dbPage } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';

export const POST = withTenant({ capability: 'invoice.write' }, async (_r, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  await workflow('mark_invoice_sent', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_invoice_id: id });
  return json({ id });
});
