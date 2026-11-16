import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson, parseQuery } from '@/server/api/validate';

import { toApi, toColumns } from '@/server/api/rows';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { rows, table } from '@/server/api/compensation';
import { z } from 'zod';
import { dividendSchema } from '@northledger/validation';
import { buildDividendDeclare } from '@northledger/domain/compensation';
export const GET = withTenant({ capability: 'dividend.read' }, async (request, ctx) => {
  const q = parseQuery(
    request,
    z.object({ taxYear: z.coerce.number().int().optional(), shareholderId: z.uuid().optional() }),
  );
  let query = table(ctx, 'dividend_distributions')
    .select(
      'id, shareholder_id, declaration_date, payment_date, dividend_type, gross_amount::text, tax_year, payment_reference, supporting_document_id, t5_status, notes, status, settlement_method, settlement_bank_account_id, cancel_reason, cancelled_on, created_at',
    )
    .eq('corporation_id', ctx.corporationId);
  if (q.taxYear) query = query.eq('tax_year', q.taxYear);
  if (q.shareholderId) query = query.eq('shareholder_id', q.shareholderId);
  const items = await rows(query.order('declaration_date', { ascending: false }).limit(200));
  const sh = await rows(
    table(ctx, 'shareholders').select('id, name').eq('corporation_id', ctx.corporationId),
  );
  const names = new Map(sh.map((s) => [String(s.id), String(s.name)]));
  return json({
    items: items.map((r) => ({
      ...toApi(r),
      shareholderName: names.get(String(r.shareholder_id)) ?? null,
    })),
  });
});
export const POST = withTenant({ capability: 'dividend.write' }, async (request, ctx) => {
  const b = await parseJson(request, dividendSchema);
  const id = await workflow<string>('declare_dividend', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_payload: toColumns(b),
    p_lines: postingLines(() =>
      buildDividendDeclare({ amount: b.grossAmount, shareholderId: b.shareholderId }),
    ),
  });
  return json({ id }, { status: 201 });
});
