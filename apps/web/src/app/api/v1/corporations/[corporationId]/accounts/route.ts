import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { accountCreateSchema } from '@northledger/validation';
export const GET = withTenant({ capability: 'report.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('chart_of_accounts' as never)
      .select('*')
      .eq('corporation_id', ctx.corporationId)
      .order('code') as never,
  );
  return json({
    items: ((rows ?? []) as unknown as Record<string, unknown>[]).map((r) => toApi(r)),
  });
});
export const POST = withTenant(
  { capability: 'corporation.operational_settings' },
  async (request, ctx) => {
    const b = await parseJson(request, accountCreateSchema);
    const id = await workflow<string>('create_account', {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_code: b.code,
      p_name: b.name,
      p_account_type: b.accountType,
      p_gifi_code: b.gifiCode ?? null,
    });
    return json({ id }, { status: 201 });
  },
);
