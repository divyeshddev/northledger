import { updateClientSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import {
  CLIENT_COLUMNS,
  CONTACT_COLUMNS,
  CONTRACT_COLUMNS,
  CONTRACT_DECIMALS,
} from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'client.read' }, async (_request, ctx, params) => {
  const clientId = idParam(params, 'clientId');
  const client = await dbCall(
    ctx.supabase
      .from('clients')
      .select(CLIENT_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', clientId)
      .maybeSingle(),
  );
  if (!client) throw problems.notFound();
  const [contacts, contracts] = await Promise.all([
    dbCall(
      ctx.supabase
        .from('client_contacts')
        .select(CONTACT_COLUMNS)
        .eq('corporation_id', ctx.corporationId)
        .eq('client_id', clientId)
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: true }),
    ),
    dbCall(
      ctx.supabase
        .from('contracts')
        .select(CONTRACT_COLUMNS)
        .eq('corporation_id', ctx.corporationId)
        .eq('client_id', clientId)
        .order('created_at', { ascending: false }),
    ),
  ]);
  return json({
    ...toApi(client),
    contacts: contacts.map((c) => toApi(c)),
    contracts: contracts.map((c) => toApi(c, CONTRACT_DECIMALS)),
  });
});

export const PATCH = withTenant({ capability: 'client.write' }, async (request, ctx, params) => {
  const clientId = idParam(params, 'clientId');
  const body = await parseJson(request, updateClientSchema);
  const row = await dbCall(
    ctx.supabase
      .from('clients')
      .update(toColumns(body) as never)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', clientId)
      .select(CLIENT_COLUMNS)
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  return json(toApi(row));
});
