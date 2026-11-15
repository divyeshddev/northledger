import {
  canTransitionContract,
  validateContractTerms,
  type ContractStatus,
} from '@northledger/domain/business';
import { updateContractSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { CONTRACT_COLUMNS, CONTRACT_DECIMALS } from '@/server/api/resources';
import { toApi, toColumns } from '@/server/api/rows';
import { idParam, parseJson } from '@/server/api/validate';

export const GET = withTenant({ capability: 'contract.read' }, async (_request, ctx, params) => {
  const row = await dbCall(
    ctx.supabase
      .from('contracts')
      .select(`${CONTRACT_COLUMNS}, client:clients(id, name, company_name, status)`)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'contractId'))
      .maybeSingle(),
  );
  if (!row) throw problems.notFound();
  const { client, ...c } = row;
  return json({ ...toApi(c, CONTRACT_DECIMALS), client: client ? toApi(client) : null });
});

/**
 * PATCH merges the change into the stored contract and applies the shared domain rules to the RESULT, so a change of billing
 * model must also clear the rates it no longer uses; status moves follow the documented transitions.
 */
export const PATCH = withTenant({ capability: 'contract.write' }, async (request, ctx, params) => {
  const contractId = idParam(params, 'contractId');
  const body = await parseJson(request, updateContractSchema);
  const current = await dbCall(
    ctx.supabase
      .from('contracts')
      .select(CONTRACT_COLUMNS)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', contractId)
      .maybeSingle(),
  );
  if (!current) throw problems.notFound();
  const merged = { ...toApi(current, CONTRACT_DECIMALS), ...body } as Record<string, unknown>;
  const issue = validateContractTerms(
    merged as unknown as Parameters<typeof validateContractTerms>[0],
  )[0];
  if (issue) throw problems.invalid(issue.message, { fields: { [issue.field]: issue.message } });
  if (body.status && body.status !== current.status) {
    if (!canTransitionContract(current.status as ContractStatus, body.status))
      throw problems.invalid('That status change is not allowed.');
  }
  const row = await dbCall(
    ctx.supabase
      .from('contracts')
      .update(toColumns(body) as never)
      .eq('corporation_id', ctx.corporationId)
      .eq('id', contractId)
      .select(CONTRACT_COLUMNS)
      .maybeSingle(),
    { conflict: 'A contract with that number already exists.' },
  );
  if (!row) throw problems.notFound();
  return json(toApi(row, CONTRACT_DECIMALS));
});
