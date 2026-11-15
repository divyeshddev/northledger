import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { invoiceDraftSchema } from '@northledger/validation';
import { buildInvoicePayload } from '@/server/api/financial';

export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const inv = await dbCall(
    ctx.supabase
      .from('invoice_overview' as never)
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle() as never,
  );
  if (!inv) throw problems.notFound();
  const lines = await dbCall(
    ctx.supabase
      .from('invoice_lines')
      .select(
        'id, line_no, description, quantity::text, unit_price::text, line_total::text, tax_code, tax_rate::text, tax_amount::text, revenue_account_id',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id)
      .order('line_no'),
  );
  const time = await dbCall(
    ctx.supabase
      .from('invoice_time_entries')
      .select('time_entry_id, invoice_line_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id),
  );
  const allocations = await dbCall(
    ctx.supabase
      .from('live_payment_allocations')
      .select('id, payment_id, amount::text, allocated_on')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id)
      .order('allocated_on'),
  );
  return json({
    ...toApi(inv as unknown as Record<string, unknown>),
    lines: (lines ?? []).map((l) => toApi(l)),
    timeEntries: (time ?? []).map((t) => toApi(t)),
    payments: (allocations ?? []).map((a) => toApi(a)),
  });
});

export const PUT = withTenant({ capability: 'invoice.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const body = await parseJson(request, invoiceDraftSchema);
  const payload = await buildInvoicePayload(ctx, body);
  await workflow('save_invoice_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: id,
    p_payload: payload,
  });
  return json({ id });
});

export const DELETE = withTenant({ capability: 'invoice.write' }, async (_r, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  await workflow('delete_invoice_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: id,
  });
  return json({ id });
});
