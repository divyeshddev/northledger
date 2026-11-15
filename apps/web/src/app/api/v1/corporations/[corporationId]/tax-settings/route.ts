import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { toApi } from '@/server/api/rows';

/** GST/HST registration, GST/HST method and payroll status HISTORIES (dated rows, newest first). */
export const GET = withTenant({ capability: 'corporation.read' }, async (_request, ctx) => {
  const [registrations, methods, payroll] = await Promise.all([
    dbCall(
      ctx.supabase
        .from('corporation_gst_registrations')
        .select('id, registered, gst_hst_number, filing_frequency, effective_from, effective_to')
        .eq('corporation_id', ctx.corporationId)
        .order('effective_from', { ascending: false }),
    ),
    dbCall(
      ctx.supabase
        .from('corporation_gst_methods')
        .select('id, method, effective_from, effective_to')
        .eq('corporation_id', ctx.corporationId)
        .order('effective_from', { ascending: false }),
    ),
    dbCall(
      ctx.supabase
        .from('corporation_payroll_settings')
        .select('id, payroll_account_status, remitter_type, effective_from, effective_to')
        .eq('corporation_id', ctx.corporationId)
        .order('effective_from', { ascending: false }),
    ),
  ]);
  return json({
    gstRegistrations: registrations.map((r) => toApi(r)),
    gstMethods: methods.map((r) => toApi(r)),
    payrollSettings: payroll.map((r) => toApi(r)),
  });
});
