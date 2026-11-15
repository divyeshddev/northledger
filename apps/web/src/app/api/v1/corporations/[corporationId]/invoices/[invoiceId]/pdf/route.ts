import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall, dbPage } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { renderInvoicePdf } from '@/server/services/invoice-pdf';

/** The PDF is rendered from the frozen snapshot of an issued invoice, so editing a client later never changes it. */
export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const inv = await dbCall(ctx.supabase.from('invoices').select('invoice_number, status, issue_date, due_date, subtotal::text, tax_total::text, total::text, notes, issued_snapshot, place_of_supply_province').eq('corporation_id', ctx.corporationId).eq('id', id).maybeSingle());
  if (!inv) throw problems.notFound();
  if (inv.status === 'draft') throw problems.invalid('Issue the invoice first: a draft has no number and no PDF.');
  const lines = await dbCall(ctx.supabase.from('invoice_lines').select('line_no, description, quantity::text, unit_price::text, line_total::text, tax_code, tax_rate::text, tax_amount::text').eq('corporation_id', ctx.corporationId).eq('invoice_id', id).order('line_no'));
  const bytes = await renderInvoicePdf({ invoice: inv as never, lines: (lines ?? []) as never });
  return new Response(Buffer.from(bytes), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${String(inv.invoice_number).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
});
