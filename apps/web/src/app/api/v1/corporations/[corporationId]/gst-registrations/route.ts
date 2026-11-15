import { setGstRegistrationSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const POST = withTenant(
  { capability: 'corporation.legal_settings' },
  async (request, ctx) => {
    const b = await parseJson(request, setGstRegistrationSchema);
    const id = await dbCall(
      ctx.supabase.rpc('set_gst_registration', {
        p_corporation_id: ctx.corporationId,
        p_registered: b.registered,
        p_gst_hst_number: (b.gstHstNumber ?? null) as never,
        p_filing_frequency: (b.filingFrequency ?? null) as never,
        p_effective_from: b.effectiveFrom,
      }),
    );
    return json({ id }, { status: 201 });
  },
);
