import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { toApi } from '@/server/api/rows';
import { numberingSchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('number_sequences')
      .select('kind, prefix, padding, include_year, next_value::text')
      .eq('corporation_id', ctx.corporationId),
  );
  return json({ items: (rows ?? []).map((r) => toApi(r)) });
});
export const PUT = withTenant(
  { capability: 'corporation.operational_settings' },
  async (request, ctx) => {
    const b = await parseJson(request, numberingSchema);
    await dbCall(
      ctx.supabase.rpc('set_numbering_format', {
        p_corporation_id: ctx.corporationId,
        p_kind: b.kind,
        p_prefix: b.prefix,
        p_padding: b.padding,
        p_include_year: b.includeYear,
      }),
    );
    return json({ ok: true });
  },
);
