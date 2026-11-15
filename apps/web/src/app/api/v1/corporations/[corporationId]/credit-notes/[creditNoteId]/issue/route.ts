import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { issueSchema } from '@northledger/validation';
export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'creditNoteId');
  const body = await parseJson(request, issueSchema);
  const entryId = await workflow<string>('issue_credit_note', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_credit_note_id: id,
    p_expected_row_version: body.expectedRowVersion ?? null,
  });
  return json({ id, entryId });
});
