import { exportQuery } from '@northledger/validation';
import { withTenant } from '@/server/api/guards';
import { RATES } from '@/server/api/rate-limit';
import { json } from '@/server/api/respond';
import { parseQuery } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

export const dynamic = 'force-dynamic';

/**
 * Full data export of one corporation, in pages so no request holds the whole dataset (a phone can page it too).
 * Without `table`: the manifest (every table and its row count), which is audited. With `table`, `offset`, `limit`: one page of
 * rows, numeric columns as exact decimal text. Needs `export.create`, which is not a write capability, so a lapsed workspace can
 * still export. The actor, the capability and the table are all re-verified in SQL.
 */
export const GET = withTenant(
  { capability: 'export.create', rate: RATES.upload, rateKey: 'export' },
  async (request, ctx) => {
    const q = parseQuery(request, exportQuery);
    const body = q.table
      ? {
          table: q.table,
          offset: q.offset,
          limit: q.limit,
          rows: await workflow('export_rows', {
            p_actor_user_id: ctx.userId,
            p_corporation_id: ctx.corporationId,
            p_table: q.table,
            p_offset: q.offset,
            p_limit: q.limit,
          }),
        }
      : await workflow('export_manifest', {
          p_actor_user_id: ctx.userId,
          p_corporation_id: ctx.corporationId,
        });
    const res = json(body);
    res.headers.set('cache-control', 'no-store');
    return res;
  },
);
