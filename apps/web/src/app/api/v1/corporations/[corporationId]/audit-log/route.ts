import { auditQuerySchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseQuery } from '@/server/api/validate';

/**
 * Keyset pagination by created_at. The lower bound also lets Postgres prune the monthly partitions: an unbounded read
 * scans every partition (recorded in the Phase 2a spike).
 */
export const GET = withTenant({ capability: 'audit.read' }, async (request, ctx) => {
  const q = parseQuery(request, auditQuerySchema);
  // Only the CURSOR is an upper bound: the app's clock and the database's clock can differ by seconds, so "now" is never
  // used as one. The 90-day window below is the lower bound that lets Postgres prune monthly partitions.
  const windowStart = new Date(
    Date.parse(q.before ?? new Date().toISOString()) - 90 * 86400_000,
  ).toISOString();
  let query = ctx.supabase
    .from('audit_log_view')
    .select('id, actor_user_id, actor_kind, action, entity_type, entity_id, created_at, metadata')
    .eq('corporation_id', ctx.corporationId)
    .gte('created_at', windowStart);
  if (q.before) query = query.lt('created_at', q.before);
  const rows = await dbCall(query.order('created_at', { ascending: false }).limit(q.limit));
  return json({
    items: rows,
    next: rows.length === q.limit ? rows[rows.length - 1]!.created_at : null,
  });
});
