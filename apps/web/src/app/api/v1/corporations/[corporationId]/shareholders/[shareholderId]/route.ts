import { updateShareholderSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { SHAREHOLDER_COLUMNS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const PATCH = withTenant(
  { capability: 'shareholder.write' },
  async (request, ctx, params) => {
    const body = await parseJson(request, updateShareholderSchema);
    const row = await dbCall(
      ctx.supabase
        .from('shareholders')
        .update(toColumns(body) as never)
        .eq('corporation_id', ctx.corporationId)
        .eq('id', idParam(params, 'shareholderId'))
        .select(SHAREHOLDER_COLUMNS)
        .maybeSingle(),
      { conflict: 'A shareholder with that name already exists.' },
    );
    if (!row) throw problems.notFound();
    return json(toApi(row));
  },
);
