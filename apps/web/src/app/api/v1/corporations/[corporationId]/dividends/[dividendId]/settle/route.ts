import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';

import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';

import { settleDividendSchema } from '@northledger/validation';
import { buildDividendSettle } from '@northledger/domain/compensation';
export const POST = withTenant({ capability: 'dividend.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'dividendId');
  const b = await parseJson(request, settleDividendSchema);
  const d = (
    await rows(
      table(ctx, 'dividend_distributions')
        .select('shareholder_id, gross_amount::text')
        .eq('corporation_id', ctx.corporationId)
        .eq('id', id),
    )
  )[0];
  if (!d) throw problems.notFound();
  const entry = await workflow<string>('settle_dividend', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_dividend_id: id,
    p_paid_on: b.paidOn,
    p_method: b.method,
    p_bank_account_id: b.bankAccountId ?? null,
    p_reference: b.reference ?? null,
    p_lines: postingLines(() =>
      buildDividendSettle({
        amount: String(d.gross_amount),
        shareholderId: String(d.shareholder_id),
        method: b.method,
        bankAccountId: b.bankAccountId ?? undefined,
      }),
    ),
  });
  return json({ entryId: entry });
});
