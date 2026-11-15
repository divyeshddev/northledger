import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildPaymentReceive } from '@northledger/domain/accounting';
import { Money } from '@northledger/domain/money';
import { toApi } from '@/server/api/rows';
import { paymentSchema } from '@northledger/validation';

export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('payments')
      .select(
        'id, client_id, bank_account_id, payment_date, amount::text, method, reference, notes, voided_at, void_reason, created_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('payment_date', { ascending: false })
      .limit(200),
  );
  const un = await dbCall(
    ctx.supabase
      .from('payment_unapplied')
      .select('payment_id, unapplied::text')
      .eq('corporation_id', ctx.corporationId),
  );
  const map = new Map((un ?? []).map((u) => [u.payment_id, String(u.unapplied)]));
  return json({
    items: (rows ?? []).map((r) => ({ ...toApi(r), unapplied: map.get(r.id) ?? '0.00' })),
  });
});
export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx) => {
  const b = await parseJson(request, paymentSchema);
  const allocated = Money.sum(b.allocations.map((a) => Money.parse(a.amount))).toString();
  const id = await workflow<string>('record_payment', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_lines: postingLines(() =>
      buildPaymentReceive({ bankAccountId: b.bankAccountId, amount: b.amount, allocated }),
    ),
    p_payload: {
      client_id: b.clientId,
      bank_account_id: b.bankAccountId,
      payment_date: b.paymentDate,
      amount: b.amount,
      method: b.method,
      reference: b.reference ?? null,
      notes: b.notes ?? null,
      client_request_id: b.clientRequestId,
      allocations: b.allocations.map((a) => ({ invoice_id: a.invoiceId, amount: a.amount })),
    },
  });
  return json({ id }, { status: 201 });
});
