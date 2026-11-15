import { setPayrollSettingsSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const POST = withTenant(
  { capability: 'corporation.legal_settings' },
  async (request, ctx) => {
    const b = await parseJson(request, setPayrollSettingsSchema);
    const id = await dbCall(
      ctx.supabase.rpc('set_payroll_settings', {
        p_corporation_id: ctx.corporationId,
        p_payroll_account_status: b.payrollAccountStatus,
        p_remitter_type: (b.remitterType ?? null) as never,
        p_effective_from: b.effectiveFrom,
      }),
    );
    return json({ id }, { status: 201 });
  },
);
