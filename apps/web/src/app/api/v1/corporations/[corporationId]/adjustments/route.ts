import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { adjustmentSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'journal.adjust' }, async (request, ctx) => {
  const b = await parseJson(request, adjustmentSchema);
  const lines = b.lines.map((l) => ({
    account_id: l.accountId, ...(l.debit ? { debit: l.debit } : {}), ...(l.credit ? { credit: l.credit } : {}),
    ...(l.memo ? { memo: l.memo } : {}), ...(l.shareholderId ? { shareholder_id: l.shareholderId } : {}),
  }));
  const entryId = await workflow<string>('post_adjustment', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_request_id: b.requestId, p_date: b.entryDate, p_description: b.description, p_lines: lines });
  return json({ entryId }, { status: 201 });
});
