import { importClientsSchema } from '@northledger/validation';
import { withTenant } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';
import { workflow } from '@/server/services/workflows';

/**
 * Apply an already-checked client list as one batch. All rows go in or none do; names that already exist are skipped and counted.
 * The caller has previewed the rows in the browser, but nothing here relies on that: the database re-checks every row.
 */
export const POST = withTenant({ capability: 'client.write' }, async (request, ctx) => {
  const body = await parseJson(request, importClientsSchema);
  const result = await workflow<{ batch_id: string; imported: number; skipped_duplicates: number }>(
    'import_clients',
    {
      p_actor_user_id: ctx.userId,
      p_corporation_id: ctx.corporationId,
      p_file_name: body.fileName,
      p_rows: body.rows,
    },
  );
  return json(
    {
      batchId: result.batch_id,
      imported: result.imported,
      skippedDuplicates: result.skipped_duplicates,
    },
    { status: 201 },
  );
});
