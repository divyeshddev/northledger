import { updateTimeEntrySchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { TIME_COLUMNS, TIME_DECIMALS } from '@/server/api/resources';
import { toApi } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const PATCH = withTenant({ capability: 'time.write' }, async (request, ctx, params) => {
  const b = await parseJson(request, updateTimeEntrySchema);
  const patch: Record<string, unknown> = {};
  if (b.contractId !== undefined) patch.contract_id = b.contractId;
  if (b.date !== undefined) patch.entry_date = b.date;
  if (b.quantity !== undefined) patch.quantity = b.quantity;
  if (b.unit !== undefined) patch.unit = b.unit;
  if (b.description !== undefined) patch.description = b.description;
  if (b.billable !== undefined) patch.is_billable = b.billable;
  const row = await dbCall(
    ctx.supabase
      .from('time_entries')
      .update(patch as never)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'entryId'))
      .select(TIME_COLUMNS)
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  return json(toApi(row, TIME_DECIMALS));
});

export const DELETE = withTenant({ capability: 'time.write' }, async (_request, ctx, params) => {
  const rows = await dbCall(
    ctx.supabase
      .from('time_entries')
      .delete()
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'entryId'))
      .select('id'),
  );
  if (rows.length === 0) throw problems.notFound();
  return json({ ok: true });
});
