import { createContractSchema, contractListQuery } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { CONTRACT_COLUMNS, CONTRACT_DECIMALS } from '@/server/api/resources';
import { searchPattern, toApi, toColumns } from '@/server/api/rows';
import { parseJson, parseQuery } from '@/server/api/validate';
import { syncFilter, syncMeta, syncOrder, syncStart } from '@/server/api/sync';

const OPEN = ['draft', 'active', 'on_hold'];

export const GET = withTenant({ capability: 'contract.read' }, async (request, ctx) => {
  const q = parseQuery(request, contractListQuery);
  const startedAt = syncStart();
  let query = ctx.supabase
    .from('contracts')
    .select(`${CONTRACT_COLUMNS}, client:clients(id, name, company_name)`, { count: 'exact' })
    .eq('corporation_id', ctx.corporationId);
  if (q.clientId) query = query.eq('client_id', q.clientId);
  if (q.status === 'open') query = query.in('status', OPEN);
  else if (q.status !== 'all') query = query.eq('status', q.status);
  const pattern = searchPattern(q.q);
  if (pattern) query = query.or(`title.ilike.${pattern},contract_number.ilike.${pattern}`);
  query = syncFilter(query, q);
  const page = await dbPage(
    syncOrder(query, q, (x) => x.order('created_at', { ascending: false })).range(
      q.offset,
      q.offset + q.limit - 1,
    ),
  );
  return json({
    items: page.data.map(({ client, ...c }) => ({
      ...toApi(c, CONTRACT_DECIMALS),
      client: client ? toApi(client) : null,
    })),
    ...syncMeta(q, page.count, page.data.length, startedAt),
  });
});

export const POST = withTenant({ capability: 'contract.write' }, async (request, ctx) => {
  const body = await parseJson(request, createContractSchema);
  const row = await dbCall(
    ctx.supabase
      .from('contracts')
      .insert({ corporation_id: ctx.corporationId, ...toColumns(body) } as never)
      .select(CONTRACT_COLUMNS)
      .single(),
    { conflict: 'A contract with that number already exists.' },
  );
  return json(toApi(row, CONTRACT_DECIMALS), { status: 201 });
});
