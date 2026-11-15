import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { issueSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const body = await parseJson(request, issueSchema);
  const entryId = await workflow<string>('post_expense', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_expense_id: id, p_expected_row_version: body.expectedRowVersion ?? null });
  return json({ id, entryId });
});
