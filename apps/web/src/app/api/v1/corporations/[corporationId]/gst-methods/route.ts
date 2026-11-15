import { setGstMethodSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const POST = withTenant(
  { capability: 'corporation.legal_settings' },
  async (request, ctx) => {
    const b = await parseJson(request, setGstMethodSchema);
    const id = await dbCall(
      ctx.supabase.rpc('set_gst_method', {
        p_corporation_id: ctx.corporationId,
        p_method: b.method,
        p_effective_from: b.effectiveFrom,
      }),
    );
    return json({ id }, { status: 201 });
  },
);
