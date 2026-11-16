import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';

import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { loadWorksheet } from '@/server/api/compensation';

import { fileGstHstSchema } from '@northledger/validation';
import { buildGstHstFiling } from '@northledger/domain/tax';
/**
 * Recording the return is FINAL: it posts R13 and locks the months of the period. The figures are re-read from the ledger on
 * the server and must equal what the person reviewed. A Quick Method remittance is what the person entered from the return.
 */
export const POST = withTenant({ capability: 'gst.file' }, async (request, ctx, params) => {
  const id = idParam(params, 'periodId');
  const b = await parseJson(request, fileGstHstSchema);
  const { worksheet, figures, method } = await loadWorksheet(ctx, id);
  if (
    b.reviewed.taxCollected !== figures.taxCollected ||
    b.reviewed.itcClaimed !== figures.itcClaimed
  )
    throw problems.conflict(
      'The ledger changed since you opened the worksheet. Reload it and review the figures again.',
    );
  if (method === 'quick' && !b.quickRemittance)
    throw problems.invalid('Enter the Quick Method remittance from your return.');
  if (method === 'regular' && b.quickRemittance)
    throw problems.invalid('A remittance applies to the Quick Method only.');
  await workflow('file_gst_hst_period', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_period_id: id,
    p_client_request_id: b.clientRequestId,
    p_filed_on: b.filedOn,
    p_confirmation: b.confirmationNumber ?? null,
    p_expected: { tax_collected: figures.taxCollected, itc_claimed: figures.itcClaimed },
    p_method: method,
    p_quick_remittance: b.quickRemittance ?? null,
    p_quick_estimate: worksheet.quick?.estimatedRemittance ?? null,
    p_sales_total: figures.salesTotal,
    p_snapshot: worksheet,
    p_rule_versions: worksheet.estimate.ruleVersions,
    p_lines: postingLines(() =>
      buildGstHstFiling({
        taxCollected: figures.taxCollected,
        itcClaimed: figures.itcClaimed,
        method,
        quickRemittance: b.quickRemittance ?? null,
      }),
    ),
  });
  return json({ id });
});
