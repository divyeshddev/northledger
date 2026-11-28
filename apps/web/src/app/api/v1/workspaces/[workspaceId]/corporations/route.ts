import { createCorporationSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { assertEntitlement } from '@/server/billing/entitlement';
import { parseJson } from '@/server/api/validate';

/** The corporations of this workspace that the caller can access (RLS decides; a scoped member sees fewer). */
export const GET = withWorkspace({}, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('corporations')
      .select(
        'id, workspace_id, legal_name, operating_name, province, fiscal_year_end_month, fiscal_year_end_day, timezone, status',
      )
      .eq('workspace_id', ctx.workspaceId)
      .order('legal_name'),
  );
  return json({ items: rows });
});

export const POST = withWorkspace({ capability: 'corporation.create' }, async (request, ctx) => {
  const b = await parseJson(request, createCorporationSchema);
  await assertEntitlement(ctx.workspaceId, { kind: 'corporations' });
  const id = await dbCall(
    ctx.supabase.rpc('create_corporation', {
      p_workspace_id: ctx.workspaceId,
      p_legal_name: b.legalName,
      p_operating_name: b.operatingName,
      p_business_number: b.businessNumber,
      p_province: b.province,
      p_incorporation_date: b.incorporationDate,
      p_fiscal_year_end_month: b.fiscalYearEndMonth,
      p_fiscal_year_end_day: b.fiscalYearEndDay,
      p_timezone: b.timezone,
    }),
  );
  return json({ id }, { status: 201 });
});
