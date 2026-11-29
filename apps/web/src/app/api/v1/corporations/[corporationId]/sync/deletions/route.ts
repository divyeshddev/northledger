import { syncDeletionsQuery } from '@northledger/validation';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseQuery } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/**
 * Which rows were hard-deleted since a time: draft invoices, draft expenses and unbilled time entries (everything else is voided
 * or archived, never deleted). A sync client calls this with the same `since` it uses for `updatedSince`, then removes those ids
 * locally. `horizon` is the oldest deletion still kept: when the client's last sync is older, it does a full refresh instead.
 */
export const GET = withTenant({ capability: 'corporation.read' }, async (request, ctx) => {
  const q = parseQuery(request, syncDeletionsQuery);
  const syncedAt = new Date().toISOString();
  const out = await workflow<{
    items: { table: string; id: string; deletedAt: string }[];
    horizon: string;
  }>('sync_deletions', {
    p_actor_user_id: ctx.userId,
    p_corporation_id: ctx.corporationId,
    p_since: q.since ?? null,
    p_limit: q.limit,
  });
  return json({ ...out, syncedAt });
});
