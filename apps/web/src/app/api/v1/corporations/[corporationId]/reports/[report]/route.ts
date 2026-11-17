import { roleHas } from '@northledger/domain/permissions';
import { reportNameSchema, reportQuerySchema } from '@northledger/validation';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { runReport } from '@/server/api/reports';
import { parseQuery } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/**
 * Reports and the dashboard, all built from one ledger read (workflow.report_balances) by the shared builders in
 * packages/domain/src/reporting. `?format=csv` returns the same figures as a download; it needs export.create and is audited
 * before the file is produced. Read-only: nothing here posts or changes anything.
 */
export const GET = withTenant({ capability: 'report.read' }, async (request, ctx, params) => {
  const parsed = reportNameSchema.safeParse(params.report);
  if (!parsed.success) throw problems.notFound();
  const report = parsed.data;
  const q = parseQuery(request, reportQuerySchema);
  if (q.format === 'csv') {
    if (report === 'dashboard')
      throw problems.invalid('The dashboard cannot be exported as a file.');
    if (!roleHas(ctx.role, 'export.create')) throw problems.forbidden();
    // Built (and so validated) first, so a refused request leaves no audit record; the audit row is still written before the file is sent.
    const result = await runReport(ctx, report, q);
    await workflow('log_report_export', {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_report: report,
      p_from: q.from,
      p_to: q.to,
      p_format: 'csv',
    });
    return new Response(result.csv(), {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${report}-${q.from}-to-${q.to}.csv"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  }
  return json((await runReport(ctx, report, q)).body);
});
