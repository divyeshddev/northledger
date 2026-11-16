import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';

import { toApi } from '@/server/api/rows';

import { rows, table } from '@/server/api/compensation';

import { PAYROLL_CALCULATOR_URL } from '@northledger/domain/compensation';
export const GET = withTenant({ capability: 'payroll.read' }, async (_r, ctx) => {
  const refs = await rows(
    table(ctx, 'payroll_reference_lookup').select('*').order('tax_year', { ascending: false }),
  );
  return json({
    calculatorUrl: PAYROLL_CALCULATOR_URL,
    items: refs.map((r) => toApi(r)),
    notice:
      'NorthLedger does not calculate payroll deductions. Use the CRA payroll deductions online calculator and enter the amounts. The reference figures are used only for warnings and are not verified by a person.',
  });
});
