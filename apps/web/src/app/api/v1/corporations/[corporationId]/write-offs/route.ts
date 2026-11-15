import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { dbCall } from '@/server/api/db';
import { toApi } from '@/server/api/rows';

export const GET = withTenant({ capability: 'invoice.read' }, async (_r, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('invoice_write_offs')
      .select(
        'id, invoice_id, amount::text, written_off_on, reason, review_status, reviewed_at, created_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('written_off_on', { ascending: false })
      .limit(200),
  );
  return json({ items: (rows ?? []).map((r) => toApi(r)) });
});
