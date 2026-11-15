import { setShareholdingSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';

/** Records a holding of one share class from a date. The database closes the previous holding of that class the day before. */
export const POST = withTenant(
  { capability: 'shareholder.write' },
  async (request, ctx, params) => {
    const b = await parseJson(request, setShareholdingSchema);
    const id = await dbCall(
      ctx.supabase.rpc('set_shareholding', {
        p_corporation_id: ctx.corporationId,
        p_shareholder_id: idParam(params, 'shareholderId'),
        p_share_class: b.shareClass,
        p_class_is_voting: b.isVoting,
        p_ownership_percentage: b.ownershipPercentage as unknown as number,
        p_effective_from: b.effectiveFrom,
      }),
    );
    return json({ id }, { status: 201 });
  },
);
