import { createBankAccountSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { BANK_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'bank_account.read' }, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('bank_accounts')
      .select(BANK_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .order('status', { ascending: true })
      .order('name'),
  );
  return json({ items: rows.map((r) => toApi(r)) });
});

export const POST = withTenant({ capability: 'bank_account.write' }, async (request, ctx) => {
  const body = await parseJson(request, createBankAccountSchema);
  const row = await dbCall(
    ctx.supabase
      .from('bank_accounts')
      .insert({ corporation_id: ctx.corporationId, ...toColumns(body) } as never)
      .select(BANK_COLUMNS)
      .single(),
    { conflict: 'You already have an account with that name.' },
  );
  return json(toApi(row), { status: 201 });
});
