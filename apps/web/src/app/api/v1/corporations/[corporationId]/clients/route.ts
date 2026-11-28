import { clientListQuery, createClientSchema } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { CLIENT_COLUMNS, CONTACT_COLUMNS } from '@/server/api/resources';
import { searchPattern, toApi, toColumns } from '@/server/api/rows';
import { parseJson, parseQuery } from '@/server/api/validate';
import { syncFilter, syncMeta, syncOrder, syncStart } from '@/server/api/sync';

export const GET = withTenant({ capability: 'client.read' }, async (request, ctx) => {
  const q = parseQuery(request, clientListQuery);
  const startedAt = syncStart();
  let query = ctx.supabase
    .from('clients')
    .select(`${CLIENT_COLUMNS}, primary:client_contacts(${CONTACT_COLUMNS})`, { count: 'exact' })
    .eq('corporation_id', ctx.corporationId)
    .eq('primary.is_primary', true);
  if (q.status !== 'all') query = query.eq('status', q.status);
  const pattern = searchPattern(q.q);
  if (pattern)
    query = query.or(`name.ilike.${pattern},company_name.ilike.${pattern},email.ilike.${pattern}`);
  query = syncFilter(query, q);
  const page = await dbPage(
    syncOrder(query, q, (x) => x.order('name', { ascending: true })).range(
      q.offset,
      q.offset + q.limit - 1,
    ),
  );
  return json({
    items: page.data.map(({ primary, ...c }) => ({
      ...toApi(c),
      primaryContact: primary[0] ? toApi(primary[0]) : null,
    })),
    ...syncMeta(q, page.count, page.data.length, startedAt),
  });
});

export const POST = withTenant({ capability: 'client.write' }, async (request, ctx) => {
  const { contact, ...body } = await parseJson(request, createClientSchema);
  const row = await dbCall(
    ctx.supabase
      .from('clients')
      .insert({ corporation_id: ctx.corporationId, ...toColumns(body) } as never)
      .select(CLIENT_COLUMNS)
      .single(),
  );
  if (contact) {
    await dbCall(
      ctx.supabase.from('client_contacts').insert({
        corporation_id: ctx.corporationId,
        client_id: row.id,
        ...toColumns(contact),
      } as never),
    );
  }
  return json(toApi(row), { status: 201 });
});
