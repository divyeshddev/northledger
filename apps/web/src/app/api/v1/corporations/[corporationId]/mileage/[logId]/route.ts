import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { mileageLogSchema } from '@northledger/validation';
export const PUT = withTenant({ capability: 'mileage.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'logId');
  const b = await parseJson(request, mileageLogSchema);
  await workflow('save_mileage_log', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_log_id: id, p_payload: {
    vehicle_id: b.vehicleId, log_date: b.logDate, start_location: b.startLocation ?? null, destination: b.destination ?? null, purpose: b.purpose ?? null, client_id: b.clientId ?? null,
    contract_id: b.contractId ?? null, odometer_start: b.odometerStart, odometer_end: b.odometerEnd, business_km: b.businessKm, source: b.source, notes: b.notes ?? null } });
  return json({ id });
});
export const DELETE = withTenant({ capability: 'mileage.write' }, async (_r, ctx, params) => {
  const id = idParam(params, 'logId');
  await workflow('delete_mileage_log', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_log_id: id });
  return json({ id });
});
