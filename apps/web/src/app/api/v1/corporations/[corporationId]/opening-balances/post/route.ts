import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
import { buildOpeningBalances, type OpeningLineType } from '@northledger/domain/accounting';

export const POST = withTenant({ capability: 'opening_balance.write' }, async (request, ctx) => {
  const b = await parseJson(request, z.object({ setId: z.uuid() }).strict());
  const rows = await dbCall(
    ctx.supabase
      .from('opening_balance_lines')
      .select('line_type, amount::text, bank_account_id, shareholder_id, created_at')
      .eq('corporation_id', ctx.corporationId)
      .eq('opening_balance_set_id', b.setId)
      .order('created_at'),
  );
  const lines = postingLines(() =>
    buildOpeningBalances(
      (rows ?? []).map((l) => ({
        lineType: l.line_type as OpeningLineType,
        amount: String(l.amount),
        bankAccountId: l.bank_account_id,
        shareholderId: l.shareholder_id,
      })),
    ),
  );
  const entryId = await workflow<string>('post_opening_balances', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_set_id: b.setId,
    p_lines: lines,
  });
  return json({ entryId });
});
