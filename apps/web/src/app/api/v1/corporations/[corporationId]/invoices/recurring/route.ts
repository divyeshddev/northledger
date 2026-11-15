import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { parseIsoDate } from '@northledger/domain/dates';
import { nextRecurringDate } from '@northledger/domain/business';
import { recurringDraftsSchema } from '@northledger/validation';
import { buildInvoicePayload, taxContext } from '@/server/api/financial';

/** Creates the DRAFT invoices that are due for recurring contracts. Nothing is issued or sent; the same period never makes two drafts. */
export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx) => {
  const b = await parseJson(request, recurringDraftsSchema);
  const corp = await dbCall(
    ctx.supabase.from('corporations').select('timezone').eq('id', ctx.corporationId).maybeSingle(),
  );
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: corp?.timezone ?? 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  let q = ctx.supabase
    .from('contracts')
    .select(
      'id, client_id, contract_number, title, monthly_retainer::text, recurring_cadence, recurring_interval_days, recurring_next_date, payment_terms_days',
    )
    .eq('corporation_id', ctx.corporationId)
    .eq('billing_model', 'recurring')
    .eq('status', 'active')
    .not('recurring_next_date', 'is', null)
    .lte('recurring_next_date', today);
  if (b.contractId) q = q.eq('id', b.contractId);
  const contracts = await dbCall(q);
  const created: { contractId: string; invoiceId: string; periodKey: string }[] = [];
  const skipped: { contractId: string; reason: string }[] = [];
  for (const c of contracts ?? []) {
    const date = c.recurring_next_date!;
    try {
      const { registered } = await taxContext(ctx, null, date);
      const payload = await buildInvoicePayload(ctx, {
        clientId: c.client_id,
        contractId: c.id,
        issueDate: date,
        paymentTermsDays: c.payment_terms_days ?? undefined,
        notes: null,
        lines: [
          {
            description: `${c.title} (${c.contract_number}), period starting ${date}`,
            quantity: '1',
            unitPrice: String(c.monthly_retainer),
            taxCode: registered ? 'gst_hst' : 'none',
          },
        ],
      } as never);
      const invoiceId = await workflow<string>('save_invoice_draft', {
        p_actor_user_id: ctx.userId,
        p_corporation_id: ctx.corporationId,
        p_invoice_id: null,
        p_payload: { ...payload, recurring_source_contract_id: c.id, recurring_period_key: date },
      });
      await workflow('advance_contract_recurrence', {
        p_actor_user_id: ctx.userId,
        p_corporation_id: ctx.corporationId,
        p_contract_id: c.id,
        p_expected_next: date,
        p_new_next: nextRecurringDate(
          parseIsoDate(date),
          c.recurring_cadence as 'monthly',
          c.recurring_interval_days,
        ),
      });
      created.push({ contractId: c.id, invoiceId, periodKey: date });
    } catch (e) {
      skipped.push({
        contractId: c.id,
        reason: e instanceof Error ? e.message : 'Could not create the draft.',
      });
    }
  }
  return json({ created, skipped });
});
