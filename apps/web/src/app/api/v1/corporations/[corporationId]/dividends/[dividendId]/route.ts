import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi, toColumns } from '@/server/api/rows';

import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { dividendRecordsSchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'dividend.read' }, async (_r, ctx, params) => {
  const id = idParam(params, 'dividendId');
  const d = (
    await rows(
      table(ctx, 'dividend_distributions')
        .select(
          'id, shareholder_id, declaration_date, payment_date, dividend_type, gross_amount::text, tax_year, payment_reference, supporting_document_id, t5_status, notes, status, settlement_method, settlement_bank_account_id, cancel_reason, cancelled_on, created_at',
        )
        .eq('corporation_id', ctx.corporationId)
        .eq('id', id),
    )
  )[0];
  if (!d) throw problems.notFound();
  return json(toApi(d));
});
/** T5 preparation status, the resolution document, the payment reference and notes: record keeping that never touches the ledger. */
export const PATCH = withTenant({ capability: 'dividend.write' }, async (request, ctx, params) => {
  const b = await parseJson(request, dividendRecordsSchema);
  await workflow('update_dividend_records', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_dividend_id: idParam(params, 'dividendId'),
    p_payload: toColumns(b),
  });
  return json({ ok: true });
});
