import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { toApi } from '@/server/api/rows';

/** Past imports of this corporation, newest first (what was imported, skipped, and what an undo removed). */
export const GET = withTenant({ capability: 'client.read' }, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('import_batches')
      .select(
        'id, entity, file_name, status, rows_received, rows_imported, rows_skipped, rows_removed, rows_kept, created_at, reverted_at',
      )
      .eq('corporation_id', ctx.corporationId)
      .order('created_at', { ascending: false })
      .limit(50),
  );
  return json({ items: (rows ?? []).map((r) => toApi(r)) });
});
