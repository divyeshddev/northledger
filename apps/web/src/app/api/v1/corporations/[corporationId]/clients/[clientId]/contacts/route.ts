import { createContactSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { CONTACT_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'client.read' }, async (_request, ctx, params) => {
  const rows = await dbCall(
    ctx.supabase
      .from('client_contacts')
      .select(CONTACT_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('client_id', idParam(params, 'clientId'))
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: true }),
  );
  return json({ items: rows.map((r) => toApi(r)) });
});

export const POST = withTenant({ capability: 'client.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, createContactSchema);
  const row = await dbCall(
    ctx.supabase
      .from('client_contacts')
      .insert({
        corporation_id: ctx.corporationId,
        client_id: idParam(params, 'clientId'),
        ...toColumns(body),
      } as never)
      .select(CONTACT_COLUMNS)
      .single(),
  );
  return json(toApi(row), { status: 201 });
});
