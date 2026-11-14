import { withPublic } from '@/server/api/guards';
import { json } from '@/server/api/respond';

/** Liveness only: no tenant data, no dependency calls. The one public route (PUBLIC_ROUTE_ALLOWLIST). */
export const GET = withPublic('health', async () => json({ status: 'ok' }));
