import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { accountUpdateSchema } from '@northledger/validation';
export const PUT = withTenant({ capability: 'corporation.operational_settings' }, async (request, ctx, params) => {
  const id = idParam(params, 'accountId');
  const b = await parseJson(request, accountUpdateSchema);
  await workflow('update_account', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_account_id: id, p_name: b.name, p_is_active: b.isActive, p_gifi_code: b.gifiCode ?? null });
  return json({ id });
});
