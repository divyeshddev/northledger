import { updateCorporationSettingsSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'corporation.read' }, async (_request, ctx) => {
  const row = await dbCall(
    ctx.supabase
      .from('corporations')
      .select(
        'id, workspace_id, legal_name, operating_name, business_number, province, incorporation_date, fiscal_year_end_month, fiscal_year_end_day, timezone, functional_currency, status',
      )
      .eq('id', ctx.corporationId)
      .maybeSingle(),
  );
  return json({ ...row, role: ctx.role });
});

const COLUMN = {
  legalName: 'legal_name',
  businessNumber: 'business_number',
  province: 'province',
  incorporationDate: 'incorporation_date',
  fiscalYearEndMonth: 'fiscal_year_end_month',
  fiscalYearEndDay: 'fiscal_year_end_day',
  timezone: 'timezone',
  functionalCurrency: 'functional_currency',
  operatingName: 'operating_name',
  settings: 'settings',
} as const;

export const PATCH = withTenant(
  { capability: ['corporation.legal_settings', 'corporation.operational_settings'] },
  async (request, ctx) => {
    const body = await parseJson(request, updateCorporationSettingsSchema);
    const patch = Object.fromEntries(
      Object.entries(body).map(([k, v]) => [COLUMN[k as keyof typeof COLUMN], v]),
    );
    await dbCall(
      ctx.supabase.rpc('update_corporation_settings', {
        p_corporation_id: ctx.corporationId,
        p_patch: patch as never,
      }),
    );
    return json({ ok: true });
  },
);
