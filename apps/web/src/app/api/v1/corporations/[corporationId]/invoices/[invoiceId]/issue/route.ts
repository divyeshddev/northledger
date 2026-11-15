import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildInvoiceIssue } from '@northledger/domain/accounting';
import { issueSchema } from '@northledger/validation';

export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const body = await parseJson(request, issueSchema);
  const inv = await dbCall(
    ctx.supabase
      .from('invoices')
      .select('total::text, place_of_supply_province')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle(),
  );
  if (!inv) throw problems.notFound();
  const rows = await dbCall(
    ctx.supabase
      .from('invoice_lines')
      .select('revenue_account_id, tax_code, tax_rate::text, line_total::text, tax_amount::text')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id),
  );
  // the lines are built by the pure rule in packages/domain; the database re-verifies them against the stored rows
  const lines = postingLines(() =>
    buildInvoiceIssue({
      total: String(inv.total),
      province: inv.place_of_supply_province,
      lines: (rows ?? []).map((l) => ({
        revenueAccountId: l.revenue_account_id,
        taxCode: l.tax_code,
        taxRate: String(l.tax_rate),
        lineTotal: String(l.line_total),
        taxAmount: String(l.tax_amount),
      })),
    }),
  );
  const entryId = await workflow<string>('issue_invoice', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: id,
    p_lines: lines,
    p_expected_row_version: body.expectedRowVersion ?? null,
  });
  return json({ id, entryId });
});
