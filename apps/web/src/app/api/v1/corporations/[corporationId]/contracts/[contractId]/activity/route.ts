import { auditQuerySchema } from '@northledger/validation';
import { withTenant } from '@/server/api/guards';
import { activityFor } from '@/server/api/linked';
import { json } from '@/server/api/respond';
import { idParam, parseQuery } from '@/server/api/validate';

export const GET = withTenant({ capability: 'audit.read' }, async (request, ctx, params) => {
  const q = parseQuery(request, auditQuerySchema);
  return json(
    await activityFor(
      ctx.supabase,
      ctx.corporationId,
      'contract_id',
      idParam(params, 'contractId'),
      q.before,
      q.limit,
    ),
  );
});
