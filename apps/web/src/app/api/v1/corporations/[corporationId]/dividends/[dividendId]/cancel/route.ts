import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

import { workflow } from '@/server/services/workflows';

import { cancelDividendSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'dividend.write' }, async (request, ctx, params) => {
  const b = await parseJson(request, cancelDividendSchema);
  await workflow('cancel_dividend', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_dividend_id: idParam(params, 'dividendId'),
    p_date: b.cancelDate,
    p_reason: b.reason,
  });
  return json({ ok: true });
});
