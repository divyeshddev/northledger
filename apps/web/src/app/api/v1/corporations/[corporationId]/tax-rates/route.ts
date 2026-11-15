import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { taxRateQuerySchema } from '@northledger/validation';
import { taxContext } from '@/server/api/financial';
/** The GST/HST rate and registration for a province and date, with the rule's source and verification status. */
export const GET = withTenant({ capability: 'invoice.read' }, async (request, ctx) => {
  const q = parseQuery(request, taxRateQuerySchema);
  const t = await taxContext(ctx, q.province, q.date);
  const rows = await dbCall(ctx.supabase.from('tax_rate_lookup' as never).select('value::text, source_url, verification_status, notes, effective_from, effective_to').eq('rule', 'gst_hst').eq('scope', q.province).lte('effective_from', q.date) as never);
  const hit = ((rows ?? []) as unknown as Record<string, unknown>[]).find((r) => !r.effective_to || String(r.effective_to) >= q.date);
  return json({ registered: t.registered, rate: t.rate, source: hit ? toApi(hit) : null, estimateNotice: 'GST/HST rates here are an estimate from the CRA page recorded in the source. Confirm with your accountant.' });
});
