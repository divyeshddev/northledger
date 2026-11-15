import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { idParam, parseJson, parseQuery } from '@/server/api/validate';
import { problems } from '@/server/api/problem';
import { toApi } from '@/server/api/rows';
import { postingLines } from '@/server/api/financial';
import { workflow } from '@/server/services/workflows';
import { z } from 'zod';
import { mileageLogSchema } from '@northledger/validation';

const wire = (b: ReturnType<typeof mileageLogSchema.parse>) => ({
  vehicle_id: b.vehicleId, log_date: b.logDate, start_location: b.startLocation ?? null, destination: b.destination ?? null, purpose: b.purpose ?? null, client_id: b.clientId ?? null,
  contract_id: b.contractId ?? null, odometer_start: b.odometerStart, odometer_end: b.odometerEnd, business_km: b.businessKm, source: b.source, notes: b.notes ?? null,
  ...(b.clientRequestId ? { client_request_id: b.clientRequestId } : {}),
});
export const GET = withTenant({ capability: 'mileage.read' }, async (request, ctx) => {
  const q = parseQuery(request, z.object({ vehicleId: z.uuid().optional() }));
  let query = ctx.supabase.from('mileage_logs').select('id, vehicle_id, log_date, start_location, destination, purpose, client_id, contract_id, odometer_start::text, odometer_end::text, distance_km::text, business_km::text, source, notes, reimbursement_id').eq('corporation_id', ctx.corporationId);
  if (q.vehicleId) query = query.eq('vehicle_id', q.vehicleId);
  const rows = await dbCall(query.order('log_date', { ascending: false }).limit(300));
  return json({ items: (rows ?? []).map((r) => toApi(r)) });
});
export const POST = withTenant({ capability: 'mileage.write' }, async (request, ctx) => {
  const b = await parseJson(request, mileageLogSchema);
  const id = await workflow<string>('save_mileage_log', { p_actor_user_id: ctx.userId, p_corporation_id: ctx.corporationId, p_log_id: null, p_payload: wire(b) });
  return json({ id }, { status: 201 });
});
