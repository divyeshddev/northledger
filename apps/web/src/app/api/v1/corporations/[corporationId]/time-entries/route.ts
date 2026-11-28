import { createTimeEntrySchema, timeListQuery } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { TIME_COLUMNS, TIME_DECIMALS } from '@/server/api/resources';
import { toApi } from '@/server/api/rows';
import { parseJson, parseQuery } from '@/server/api/validate';
import { syncFilter, syncMeta, syncOrder, syncStart } from '@/server/api/sync';

export const GET = withTenant({ capability: 'time.read' }, async (request, ctx) => {
  const q = parseQuery(request, timeListQuery);
  const startedAt = syncStart();
  let query = ctx.supabase
    .from('time_entries')
    .select(
      `${TIME_COLUMNS}, contract:contracts(id, contract_number, title, billing_model, client_id)`,
      { count: 'exact' },
    )
    .eq('corporation_id', ctx.corporationId);
  if (q.from) query = query.gte('entry_date', q.from);
  if (q.to) query = query.lte('entry_date', q.to);
  if (q.contractId) query = query.eq('contract_id', q.contractId);
  if (q.clientId) {
    const mine = await dbCall(
      ctx.supabase
        .from('contracts')
        .select('id')
        .eq('corporation_id', ctx.corporationId)
        .eq('client_id', q.clientId)
        .limit(1000),
    );
    query = query.in(
      'contract_id',
      mine.length ? mine.map((c) => c.id) : ['00000000-0000-0000-0000-000000000000'],
    );
  }
  if (q.billable) query = query.eq('is_billable', q.billable === 'true');
  if (q.status) query = query.eq('status', q.status);
  query = syncFilter(query, q);
  const page = await dbPage(
    syncOrder(query, q, (x) =>
      x.order('entry_date', { ascending: false }).order('created_at', { ascending: false }),
    ).range(q.offset, q.offset + q.limit - 1),
  );
  return json({
    items: page.data.map(({ contract, ...e }) => ({
      ...toApi(e, TIME_DECIMALS),
      contract: contract ? toApi(contract) : null,
    })),
    ...syncMeta(q, page.count, page.data.length, startedAt),
  });
});

/**
 * Creates an entry. With a `clientRequestId` the call is idempotent: a retry (an offline client resending) returns the entry
 * the first call created instead of a second one.
 */
export const POST = withTenant({ capability: 'time.write' }, async (request, ctx) => {
  const b = await parseJson(request, createTimeEntrySchema);
  const find = () =>
    ctx.supabase
      .from('time_entries')
      .select(TIME_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('client_request_id', b.clientRequestId!)
      .maybeSingle();
  if (b.clientRequestId) {
    const existing = await dbCall(find());
    if (existing) return json(toApi(existing, TIME_DECIMALS), { status: 200 });
  }
  const res = await ctx.supabase
    .from('time_entries')
    .insert({
      corporation_id: ctx.corporationId,
      contract_id: b.contractId,
      entry_date: b.date,
      quantity: b.quantity as unknown as number,
      unit: b.unit,
      description: b.description ?? null,
      is_billable: b.billable,
      client_request_id: b.clientRequestId,
    } as never)
    .select(TIME_COLUMNS)
    .single();
  if (res.error?.code === '23505' && b.clientRequestId) {
    // lost a race with the same request id: return the winner
    const winner = await dbCall(find());
    if (winner) return json(toApi(winner, TIME_DECIMALS), { status: 200 });
  }
  const row = await dbCall(Promise.resolve(res));
  return json(toApi(row, TIME_DECIMALS), { status: 201 });
});
