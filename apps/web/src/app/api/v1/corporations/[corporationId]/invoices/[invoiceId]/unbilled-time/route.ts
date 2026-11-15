import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { workflow } from '@/server/services/workflows';
import { addUnbilledTimeSchema } from '@northledger/validation';
import { Money } from '@northledger/domain/money';
import { buildInvoicePayload, taxContext } from '@/server/api/financial';

/** "Add unbilled time": groups the client's unbilled billable entries by contract into lines, then saves the draft (which marks them invoiced). */
export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'invoiceId');
  const body = await parseJson(request, addUnbilledTimeSchema);
  const inv = await dbCall(
    ctx.supabase
      .from('invoices')
      .select(
        'id, client_id, contract_id, issue_date, due_date, status, payment_terms_days, notes, service_period_start, service_period_end, row_version',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle(),
  );
  if (!inv) throw problems.notFound();
  if (inv.status !== 'draft') throw problems.invalid('Only a draft invoice can take more time.');
  const contracts = await dbCall(
    ctx.supabase
      .from('contracts')
      .select('id, contract_number, title, billing_model, hourly_rate::text, daily_rate::text')
      .eq('corporation_id', ctx.corporationId)
      .eq('client_id', inv.client_id),
  );
  const byId = new Map((contracts ?? []).map((c) => [c.id, c]));
  let q = ctx.supabase
    .from('time_entries')
    .select('id, contract_id, entry_date, quantity::text, unit')
    .eq('corporation_id', ctx.corporationId)
    .eq('status', 'unbilled')
    .in('contract_id', [...byId.keys()]);
  if (body.contractId) q = q.eq('contract_id', body.contractId);
  if (body.through) q = q.lte('entry_date', body.through);
  const entries = await dbCall(q.order('entry_date'));
  if (!entries || entries.length === 0) throw problems.invalid('There is no unbilled time to add.');
  const existing = await dbCall(
    ctx.supabase
      .from('invoice_lines')
      .select('description, quantity::text, unit_price::text, tax_code, revenue_account_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id)
      .order('line_no'),
  );
  const existingTime = await dbCall(
    ctx.supabase
      .from('invoice_time_entries')
      .select('time_entry_id, invoice_line_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id),
  );
  const existingLineIds = await dbCall(
    ctx.supabase
      .from('invoice_lines')
      .select('id')
      .eq('corporation_id', ctx.corporationId)
      .eq('invoice_id', id)
      .order('line_no'),
  );
  const keep = (existing ?? []).map((l, i) => ({
    description: l.description,
    quantity: String(l.quantity),
    unitPrice: String(l.unit_price),
    taxCode: l.tax_code as 'gst_hst' | 'zero_rated' | 'exempt' | 'none',
    revenueAccountId: l.revenue_account_id ?? undefined,
    timeEntryIds: (existingTime ?? [])
      .filter((t) => t.invoice_line_id === existingLineIds?.[i]?.id)
      .map((t) => t.time_entry_id),
  }));
  const groups = new Map<string, { qty: Money; ids: string[]; first: string; last: string }>();
  for (const e of entries) {
    const g = groups.get(e.contract_id) ?? {
      qty: Money.zero(),
      ids: [],
      first: e.entry_date,
      last: e.entry_date,
    };
    g.qty = g.qty.add(Money.parse(String(e.quantity)));
    g.ids.push(e.id);
    g.last = e.entry_date;
    groups.set(e.contract_id, g);
  }
  const { registered } = await taxContext(ctx, null, inv.issue_date);
  const added = [...groups.entries()].map(([contractId, g]) => {
    const c = byId.get(contractId)!;
    const unit = c.billing_model === 'time_days' ? 'days' : 'hours';
    const rate = c.billing_model === 'time_days' ? String(c.daily_rate) : String(c.hourly_rate);
    return {
      description: `${c.title} (${c.contract_number}): ${g.qty.toString()} ${unit}, ${g.first} to ${g.last}`,
      quantity: g.qty.toString(),
      unitPrice: rate,
      taxCode: (registered ? 'gst_hst' : 'none') as 'gst_hst' | 'none',
      timeEntryIds: g.ids,
    };
  });
  const payload = await buildInvoicePayload(ctx, {
    clientId: inv.client_id,
    contractId: inv.contract_id,
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    servicePeriodStart: inv.service_period_start,
    servicePeriodEnd: inv.service_period_end,
    paymentTermsDays: inv.payment_terms_days,
    notes: inv.notes,
    lines: [...keep, ...added],
    expectedRowVersion: Number(inv.row_version),
  });
  await workflow('save_invoice_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: id,
    p_payload: payload,
  });
  return json({ id, addedEntries: entries.length });
});
