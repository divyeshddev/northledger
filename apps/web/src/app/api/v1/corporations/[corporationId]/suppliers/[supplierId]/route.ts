import { updateSupplierSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { SUPPLIER_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'supplier.read' }, async (_request, ctx, params) => {
  const row = await dbCall(
    ctx.supabase
      .from('suppliers')
      .select(SUPPLIER_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'supplierId'))
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  return json(toApi(row));
});

export const PATCH = withTenant({ capability: 'supplier.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, updateSupplierSchema);
  const row = await dbCall(
    ctx.supabase
      .from('suppliers')
      .update(toColumns(body) as never)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'supplierId'))
      .select(SUPPLIER_COLUMNS)
      .maybeSingle(),
    { conflict: 'You already have a supplier with that name.' },
  );
  if (!row) throw problems.notFound();
  return json(toApi(row));
});
