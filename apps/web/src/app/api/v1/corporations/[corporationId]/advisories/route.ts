import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { Money } from '@northledger/domain/money';
import { roleHas } from '@northledger/domain/permissions';

import { workflow } from '@/server/services/workflows';
import { rows } from '@/server/api/compensation';

import {
  personalServicesAdvisory,
  shareholderLoanAdvisory,
} from '@northledger/domain/compensation';
export const GET = withTenant({ capability: 'corporation.read' }, async (_r, ctx) => {
  const today = new Date().toISOString().slice(0, 10);
  const facts = await workflow<{
    clients_invoiced_12m: number;
    invoices_12m: number;
    non_shareholder_employees: number;
  }>('advisory_facts', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_asof: today,
  });
  const bal = await rows(
    ctx.supabase
      .from('record_balances' as never)
      .select('name, balance_debit_positive')
      .eq('corporation_id', ctx.corporationId)
      .eq('kind', 'shareholder'),
  );
  const owing = bal
    .filter((b) => Money.parse(String(b.balance_debit_positive)).isPositive())
    .map((b) => ({
      name: String(b.name),
      balance: Money.parse(String(b.balance_debit_positive)).toString(),
    }));
  const items = [
    personalServicesAdvisory({
      clientsInvoiced12m: facts.clients_invoiced_12m,
      invoices12m: facts.invoices_12m,
      nonShareholderEmployees: facts.non_shareholder_employees,
    }),
    shareholderLoanAdvisory(owing),
  ]
    .filter((a) => a !== null)
    // the employee count is payroll data: a role without payroll.read is not shown it
    .map((a) =>
      roleHas(ctx.role, 'payroll.read')
        ? a
        : { ...a, facts: a.facts.filter((f) => !f.startsWith('Employees other than')) },
    );
  return json({ items });
});
