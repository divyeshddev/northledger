import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbPage } from '@/server/api/db';
import { parseJson, parseQuery } from '@/server/api/validate';
import { syncFilter, syncMeta, syncOrder, syncStart } from '@/server/api/sync';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
import { invoiceDraftSchema, updatedSince } from '@northledger/validation';
import { buildInvoicePayload } from '@/server/api/financial';

const listQuery = z.object({
  status: z.enum(['draft', 'issued', 'void']).optional(),
  clientId: z.uuid().optional(),
  updatedSince: updatedSince,
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const GET = withTenant({ capability: 'invoice.read' }, async (request, ctx) => {
  const q = parseQuery(request, listQuery);
  const startedAt = syncStart();
  let query = ctx.supabase
    .from('invoice_overview' as never)
    .select('*', { count: 'exact' })
    .eq('corporation_id', ctx.corporationId);
  if (q.status) query = query.eq('status', q.status);
  if (q.clientId) query = query.eq('client_id', q.clientId);
  query = syncFilter(query, q);
  const { data, count } = await dbPage(
    syncOrder(query, q, (x) => x.order('issue_date', { ascending: false })).range(
      q.offset,
      q.offset + q.limit - 1,
    ) as never,
  );
  return json({
    items: (data as unknown as Record<string, unknown>[]).map((r) => toApi(r)),
    ...syncMeta(q, count, (data as unknown[]).length, startedAt),
  });
});

export const POST = withTenant({ capability: 'invoice.write' }, async (request, ctx) => {
  const body = await parseJson(request, invoiceDraftSchema);
  const payload = await buildInvoicePayload(ctx, body);
  const id = await workflow<string>('save_invoice_draft', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_invoice_id: null,
    p_payload: payload,
  });
  return json({ id }, { status: 201 });
});
