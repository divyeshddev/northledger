import { timingSafeEqual } from 'node:crypto';
import { withPublic } from '@/server/api/guards';
import { ApiProblem, problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { runErasure } from '@/server/services/workspace-deletion';

export const dynamic = 'force-dynamic';

function authorised(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !header?.startsWith('Bearer ')) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The scheduled erasure step (called daily by the platform scheduler with `Authorization: Bearer $CRON_SECRET`). Not a tenant route:
 * it takes no workspace from the caller, it works through the database's own queue of deletions that are due (grace over and the
 * six-year retention date passed or nothing to retain). Without a configured secret it is closed (503).
 */
export const POST = withPublic('erasure-runner', async (request) => {
  if (!process.env.CRON_SECRET)
    throw new ApiProblem(503, 'not_configured', 'Scheduled erasure is not set up yet.');
  if (!authorised(request.headers.get('authorization'))) throw problems.unauthenticated();
  const report = await runErasure().catch((e: unknown) => {
    throw e instanceof ApiProblem ? e : problems.internal();
  });
  return json({ erased: report.erased.length, failed: report.failed });
});
