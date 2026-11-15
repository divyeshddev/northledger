import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { idParam, parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';
import { vehicleSchema } from '@northledger/validation';
export const PUT = withTenant({ capability: 'mileage.write' }, async (request, ctx, params) => {
  const id = idParam(params, 'vehicleId');
  const b = await parseJson(request, vehicleSchema);
  await workflow('save_vehicle', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_vehicle_id: id,
    p_payload: {
      name: b.name,
      make: b.make ?? null,
      model: b.model ?? null,
      model_year: b.modelYear ?? null,
      ownership: b.ownership,
      owner_shareholder_id: b.ownerShareholderId ?? null,
      purchase_date: b.purchaseDate ?? null,
      lease_date: b.leaseDate ?? null,
      notes: b.notes ?? null,
      status: b.status,
    },
  });
  return json({ id });
});
