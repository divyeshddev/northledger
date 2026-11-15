import { saveOpeningBalancesSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { OPENING_LINE_COLUMNS } from '@/server/api/resources';
import { toApi } from '@/server/api/rows';
import { parseJson } from '@/server/api/validate';

/** The opening-balance DRAFT (nothing is posted in Phase 3; the ledger posting arrives with Phase 4). */
export const GET = withTenant({ capability: 'report.read' }, async (_request, ctx) => {
  const set = await dbCall(
    ctx.supabase
      .from('opening_balance_sets')
      .select(
        `id, as_of_date, status, deferred_to_accountant, updated_at, lines:opening_balance_lines(${OPENING_LINE_COLUMNS})`,
      )
      .eq('corporation_id', ctx.corporationId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  if (!set) return json({ set: null });
  const { lines, ...rest } = set;
  return json({ set: { ...toApi(rest), lines: lines.map((l) => toApi(l, { amount: 2 })) } });
});

export const PUT = withTenant({ capability: 'opening_balance.write' }, async (request, ctx) => {
  const b = await parseJson(request, saveOpeningBalancesSchema);
  const id = await dbCall(
    ctx.supabase.rpc('save_opening_balances', {
      p_corporation_id: ctx.corporationId,
      p_as_of_date: b.asOfDate,
      p_deferred: b.deferredToAccountant,
      // amounts travel as decimal STRINGS: no float is ever involved (the function parses them as numeric)
      p_lines: b.lines.map((l) => ({
        line_type: l.lineType,
        amount: l.amount,
        ...(l.bankAccountId ? { bank_account_id: l.bankAccountId } : {}),
        ...(l.shareholderId ? { shareholder_id: l.shareholderId } : {}),
        ...(l.memo ? { memo: l.memo } : {}),
      })) as never,
    }),
  );
  return json({ id });
});
