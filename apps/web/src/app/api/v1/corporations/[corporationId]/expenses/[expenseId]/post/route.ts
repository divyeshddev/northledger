import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { buildExpensePost } from '@northledger/domain/accounting';
import { issueSchema } from '@northledger/validation';

export const POST = withTenant({ capability: 'expense.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'expenseId');
  const body = await parseJson(request, issueSchema);
  const e = await dbCall(
    ctx.supabase
      .from('expenses')
      .select(
        'tax_code, expense_amount::text, itc_amount::text, personal_amount::text, total_amount::text, classification, personal_share_treatment, paid_by_type, paid_by_bank_account_id, paid_by_shareholder_id, charged_shareholder_id, category_id',
      )
      .eq('corporation_id', ctx.corporationId)
      .eq('id', id)
      .maybeSingle(),
  );
  if (!e) throw problems.notFound();
  const cat = await dbCall(
    ctx.supabase
      .from('expense_categories')
      .select('ledger_account_id')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', e.category_id)
      .maybeSingle(),
  );
  if (!cat) throw problems.notFound();
  const lines = postingLines(() =>
    buildExpensePost({
      taxCode: e.tax_code,
      expenseAmount: String(e.expense_amount),
      itcAmount: String(e.itc_amount),
      personalAmount: String(e.personal_amount),
      totalAmount: String(e.total_amount),
      classification: e.classification as 'operating' | 'capital',
      personalShareTreatment: e.personal_share_treatment as
        'charge_shareholder' | 'corporation_bears_review',
      paidByType: e.paid_by_type as 'bank_account' | 'shareholder' | 'unpaid',
      paidByBankAccountId: e.paid_by_bank_account_id,
      paidByShareholderId: e.paid_by_shareholder_id,
      chargedShareholderId: e.charged_shareholder_id,
      categoryAccountId: cat.ledger_account_id,
    }),
  );
  const entryId = await workflow<string>('post_expense', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_expense_id: id,
    p_lines: lines,
    p_expected_row_version: body.expectedRowVersion ?? null,
  });
  return json({ id, entryId });
});
