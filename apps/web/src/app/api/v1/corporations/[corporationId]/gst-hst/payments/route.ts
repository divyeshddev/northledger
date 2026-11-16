import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

import { toApi } from '@/server/api/rows';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { gstHstPaymentSchema } from '@northledger/validation';
import { buildGstHstPayment } from '@northledger/domain/tax';
import { Money } from '@northledger/domain/money';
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
  // More than the net tax recorded for the return is allowed (the filed return can differ by cents, an adjustment or interest), with a warning.
  let warning: string | null = null;
  if (b.periodId && (b.kind === 'remittance' || b.kind === 'refund_received')) {
    const p = (
      await rows(
        table(ctx, 'gst_hst_period_overview')
          .select('net_tax, remitted, refunded')
          .eq('corporation_id', ctx.corporationId)
          .eq('id', b.periodId),
      )
    )[0];
    if (p) {
      const due =
        b.kind === 'remittance'
          ? Money.parse(String(p.net_tax)).sub(Money.parse(String(p.remitted)))
          : Money.parse(String(p.net_tax))
              .neg()
              .sub(Money.parse(String(p.refunded)));
      if (Money.parse(b.amount).compare(due) > 0)
        warning = `This is more than the ${due.isNegative() ? '0.00' : due.toString()} still outstanding on the return as recorded in NorthLedger. The excess stays on the GST/HST payable account: check it against your filed return with your accountant.`;
    }
  }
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
  return json({ id, warning }, { status: 201 });
});
