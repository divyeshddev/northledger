import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildCreditNoteIssue } from '@northledger/domain/accounting';
import { Money } from '@northledger/domain/money';
import { issueSchema } from '@northledger/validation';

export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx, params) => {
  const id = idParam(params, 'creditNoteId');
  const body = await parseJson(request, issueSchema);
  const cn = await dbCall(
    ctx.supabase
      .from('credit_notes')
      .select('invoice_id, total::text')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle(),
  );
  if (!cn) throw problems.notFound();
  const inv = (await dbCall(
    ctx.supabase
      .from('invoice_overview' as never)
      .select('place_of_supply_province, balance')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', cn.invoice_id)
      .maybeSingle() as never,
  )) as unknown as { place_of_supply_province: string | null; balance: string } | null;
  if (!inv) throw problems.notFound();
  const rows = await dbCall(
    ctx.supabase
      .from('credit_note_lines')
      .select('revenue_account_id, tax_code, tax_rate::text, line_total::text, tax_amount::text')
      .eq('corporation_id', ctx.corporationId)
      .eq('credit_note_id', id),
  );
  const total = String(cn.total);
  const applied =
    Money.parse(total).compare(Money.parse(String(inv.balance))) <= 0 ? total : String(inv.balance);
  const lines = postingLines(() =>
    buildCreditNoteIssue({
      total,
      appliedToInvoice: applied,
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
  const entryId = await workflow<string>('issue_credit_note', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_credit_note_id: id,
    p_lines: lines,
    p_expected_row_version: body.expectedRowVersion ?? null,
  });
  return json({ id, entryId });
});
