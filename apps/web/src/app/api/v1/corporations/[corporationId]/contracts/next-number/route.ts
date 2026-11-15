import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';

/**
 * Suggests the next contract number (C-0001, C-0002 …) from the numbers in use. It is a suggestion: the database enforces
 * uniqueness, and the user can type any number.
 */
export const GET = withTenant({ capability: 'contract.read' }, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('contracts')
      .select('contract_number')
      .eq('corporation_id', ctx.corporationId)
      .limit(5000),
  );
  const used = rows
    .map((r) => /^C-(\d+)$/.exec(r.contract_number)?.[1])
    .filter((x): x is string => !!x)
    .map(Number);
  const next = (used.length ? Math.max(...used) : 0) + 1;
  return json({ contractNumber: `C-${String(next).padStart(4, '0')}` });
});
