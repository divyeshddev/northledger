import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

import { toApi } from '@/server/api/rows';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { gstHstPaymentSchema } from '@northledger/validation';
import { buildGstHstPayment } from '@northledger/domain/tax';
export const GET = withTenant({ capability: 'gst.read' }, async (_r, ctx) => {
  const items = await rows(
    table(ctx, 'gst_hst_payments')
      .select(
        'id, period_id, kind, payment_date, bank_account_id, amount::text, reference, created_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('payment_date', { ascending: false })
      .limit(200),
  );
  return json({ items: items.map((r) => toApi(r)) });
});
export const POST = withTenant({ capability: 'gst.file' }, async (request, ctx) => {
  const b = await parseJson(request, gstHstPaymentSchema);
  const id = await workflow<string>('record_gst_hst_payment', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_period_id: b.periodId ?? null,
    p_kind: b.kind,
    p_payment_date: b.paymentDate,
    p_bank_account_id: b.bankAccountId,
    p_amount: b.amount,
    p_reference: b.reference ?? null,
    p_client_request_id: b.clientRequestId,
    p_lines: postingLines(() =>
      buildGstHstPayment({ kind: b.kind, bankAccountId: b.bankAccountId, amount: b.amount }),
    ),
  });
  return json({ id }, { status: 201 });
});
