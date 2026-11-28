import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/** Undo an import: its clients are deleted unless something (an invoice, a contract, a contact) now depends on them. */
export const POST = withTenant({ capability: 'client.write' }, async (_request, ctx, params) => {
  const id = idParam(params, 'batchId');
  const result = await workflow<{ removed: number; kept: number }>('revert_import', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_batch_id: id,
  });
  return json({ removed: result.removed, kept: result.kept });
});
