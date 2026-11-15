import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildRefund } from '@northledger/domain/accounting';
import { toApi } from '@/server/api/rows';
import { refundSchema } from '@northledger/validation';

export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('refunds')
      .select(
        'id, payment_id, credit_note_id, client_id, bank_account_id, refund_date, amount::text, method, reference, notes, created_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('refund_date', { ascending: false })
      .limit(200),
  );
  return json({ items: (rows ?? []).map((r) => toApi(r)) });
});

/** Refunds money that was never applied to an invoice (an unapplied receipt or an unapplied credit note). */
export const POST = withTenant({ capability: 'invoice.void' }, async (request, ctx) => {
  const b = await parseJson(request, refundSchema);
  const id = await workflow<string>('refund_unapplied', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_lines: postingLines(() =>
      buildRefund({
        source: b.paymentId ? 'payment' : 'credit_note',
        bankAccountId: b.bankAccountId,
        amount: b.amount,
      }),
    ),
    p_payload: {
      payment_id: b.paymentId ?? null,
      credit_note_id: b.creditNoteId ?? null,
      bank_account_id: b.bankAccountId,
      refund_date: b.refundDate,
      amount: b.amount,
      method: b.method,
      reference: b.reference ?? null,
      notes: b.notes ?? null,
      client_request_id: b.clientRequestId,
    },
  });
  return json({ id }, { status: 201 });
});
