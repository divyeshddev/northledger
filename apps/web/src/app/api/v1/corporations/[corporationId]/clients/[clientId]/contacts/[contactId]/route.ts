import { updateContactSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { CONTACT_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const PATCH = withTenant({ capability: 'client.write' }, async (request, ctx, params) => {
  const body = await parseJson(request, updateContactSchema);
  const row = await dbCall(
    ctx.supabase
      .from('client_contacts')
      .update(toColumns(body) as never)
      .eq('corporation_id', ctx.corporationId)
      .eq('client_id', idParam(params, 'clientId'))
      .eq('id', idParam(params, 'contactId'))
      .select(CONTACT_COLUMNS)
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  return json(toApi(row));
});

export const DELETE = withTenant({ capability: 'client.write' }, async (_request, ctx, params) => {
  const rows = await dbCall(
    ctx.supabase
      .from('client_contacts')
      .delete()
      .eq('corporation_id', ctx.corporationId)
      .eq('client_id', idParam(params, 'clientId'))
      .eq('id', idParam(params, 'contactId'))
      .select('id'),
  );
  if (rows.length === 0) throw problems.notFound();
  return json({ ok: true });
});
