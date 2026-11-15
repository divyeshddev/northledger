import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { workflow } from '@/server/services/workflows';
import { buildInvoicePayload } from '@/server/api/financial';

export const POST = withTenant({ capability: 'invoice.write' }, async (_r, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const inv = await dbCall(
    ctx.supabase
      .from('invoices')
      .select('client_id, contract_id, payment_terms_days, notes')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle(),
  );
  if (!inv) throw problems.notFound();
  const lines = await dbCall(
    ctx.supabase
      .from('invoice_lines')
      .select('description, quantity::text, unit_price::text, tax_code, revenue_account_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id)
      .order('line_no'),
  );
  const corp = await dbCall(
    ctx.supabase.from('corporations').select('timezone').eq('id', ctx.corporationId).maybeSingle(),
  );
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: corp?.timezone ?? 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const payload = await buildInvoicePayload(ctx, {
    clientId: inv.client_id,
    contractId: inv.contract_id,
    issueDate: today,
    paymentTermsDays: inv.payment_terms_days,
    notes: inv.notes,
    lines: (lines ?? []).map((l) => ({
      description: l.description,
      quantity: String(l.quantity),
      unitPrice: String(l.unit_price),
      taxCode: l.tax_code as 'gst_hst',
      revenueAccountId: l.revenue_account_id,
    })),
  });
  const newId = await workflow<string>('save_invoice_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: null,
    p_payload: payload,
  });
  return json({ id: newId }, { status: 201 });
});
