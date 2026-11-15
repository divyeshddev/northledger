import { buildShareholderLoanAction } from '@northledger/domain/accounting';
import { postingLines } from '@/server/api/financial';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson, parseQuery } from '@/server/api/validate';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
import { loanActionSchema } from '@northledger/validation';
/** The running statement per shareholder (from the ledger) and the quick actions. */
export const GET = withTenant({ capability: 'shareholder_loan.read' }, async (request, ctx) => {
  const q = parseQuery(request, z.object({ shareholderId: z.uuid() }));
  const rows = await dbCall(
    ctx.supabase
      .from('shareholder_loan_statement' as never)
      .select(
        'entry_date, entry_id, description, memo, source_type, source_id, debit::text, credit::text, balance_owed_to_shareholder::text',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('shareholder_id', q.shareholderId)
      .order('entry_date')
      .order('posted_at')
      .order('line_no') as never,
  );
  const items = ((rows ?? []) as unknown as Record<string, unknown>[]).map((r) => toApi(r));
  const closing =
    items.length > 0 ? String(items[items.length - 1]!.balanceOwedToShareholder) : '0.00';
  const owedByShareholder = closing.startsWith('-');
  return json({
    items,
    closingBalance: closing,
    shareholderOwesCorporation: owedByShareholder,
    advisory: owedByShareholder
      ? 'This shareholder owes the corporation money. Review it with your accountant: there can be tax consequences, and NorthLedger does not calculate them.'
      : null,
  });
});
export const POST = withTenant({ capability: 'shareholder_loan.write' }, async (request, ctx) => {
  const b = await parseJson(request, loanActionSchema);
  const id = await workflow<string>('shareholder_loan_action', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_shareholder_id: b.shareholderId,
    p_action: b.action,
    p_date: b.transactionDate,
    p_bank_account_id: b.bankAccountId,
    p_amount: b.amount,
    p_memo: b.memo ?? null,
    p_client_request_id: b.clientRequestId,
    p_lines: postingLines(() =>
      buildShareholderLoanAction({
        action: b.action,
        shareholderId: b.shareholderId,
        bankAccountId: b.bankAccountId,
        amount: b.amount,
      }),
    ),
  });
  return json({ id }, { status: 201 });
});
