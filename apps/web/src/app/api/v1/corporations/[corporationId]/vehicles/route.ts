import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { parseJson } from '@/server/api/validate';
import { toApi } from '@/server/api/rows';
import { workflow } from '@/server/services/workflows';
import { vehicleSchema } from '@northledger/validation';

const wire = (b: ReturnType<typeof vehicleSchema.parse>) => ({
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
});
export const GET = withTenant({ capability: 'mileage.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('vehicles')
      .select(
        'id, name, make, model, model_year, ownership, owner_shareholder_id, purchase_date, lease_date, notes, status',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('status')
      .order('name'),
  );
  const annual = (await dbCall(
    ctx.supabase
      .from('mileage_annual' as never)
      .select('*')
      .eq('corporation_id', ctx.corporationId) as never,
  )) as unknown as Record<string, unknown>[];
  return json({
    items: (rows ?? []).map((r) => toApi(r)),
    annual: (annual ?? []).map((a) => toApi(a)),
  });
});
export const POST = withTenant({ capability: 'mileage.write' }, async (request, ctx) => {
  const b = await parseJson(request, vehicleSchema);
  const id = await workflow<string>('save_vehicle', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_vehicle_id: null,
    p_payload: wire(b),
  });
  return json({ id }, { status: 201 });
});
