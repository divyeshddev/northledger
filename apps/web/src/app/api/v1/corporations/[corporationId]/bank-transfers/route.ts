import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { transferSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'bank_account.write' }, async (request, ctx) => {
  const b = await parseJson(request, transferSchema);
  const id = await workflow<string>('record_bank_transfer', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_date: b.transferDate, p_from: b.fromAccountId, p_to: b.toAccountId, p_amount: b.amount, p_memo: b.memo ?? null, p_client_request_id: b.clientRequestId });
  return json({ id }, { status: 201 });
});
