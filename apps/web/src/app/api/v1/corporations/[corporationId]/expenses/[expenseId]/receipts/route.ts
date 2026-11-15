import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
const body = z.object({ documentId: z.uuid() }).strict();
export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const b = await parseJson(request, body);
  await workflow('attach_expense_receipt', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_expense_id: id, p_document_id: b.documentId, p_attach: true });
  return json({ id }, { status: 201 });
});
export const DELETE = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const b = await parseJson(request, body);
  await workflow('attach_expense_receipt', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_expense_id: id, p_document_id: b.documentId, p_attach: false });
  return json({ id });
});
