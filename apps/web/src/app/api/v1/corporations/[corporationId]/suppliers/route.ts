import { createSupplierSchema, supplierListQuery } from '@northledger/validation';
import { dbCall, dbPage } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { SUPPLIER_COLUMNS } from '@/server/api/resources';
import { searchPattern, toApi, toColumns } from '@/server/api/rows';
import { parseJson, parseQuery } from '@/server/api/validate';

export const GET = withTenant({ capability: 'supplier.read' }, async (request, ctx) => {
  const q = parseQuery(request, supplierListQuery);
  let query = ctx.supabase
    .from('suppliers')
    .select(SUPPLIER_COLUMNS, { count: 'exact' })
    .eq('corporation_id', ctx.corporationId);
  if (q.status !== 'all') query = query.eq('status', q.status);
  const pattern = searchPattern(q.q);
  if (pattern)
    query = query.or(`name.ilike.${pattern},email.ilike.${pattern},tax_number.ilike.${pattern}`);
  const page = await dbPage(query.order('name').range(q.offset, q.offset + q.limit - 1));
  return json({ items: page.data.map((r) => toApi(r)), total: page.count });
});

export const POST = withTenant({ capability: 'supplier.write' }, async (request, ctx) => {
  const body = await parseJson(request, createSupplierSchema);
  const row = await dbCall(
    ctx.supabase
      .from('suppliers')
      .insert({ corporation_id: ctx.corporationId, ...toColumns(body) } as never)
      .select(SUPPLIER_COLUMNS)
      .single(),
    { conflict: 'You already have a supplier with that name.' },
  );
  return json(toApi(row), { status: 201 });
});
