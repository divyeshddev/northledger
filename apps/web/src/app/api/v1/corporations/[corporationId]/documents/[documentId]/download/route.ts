import { uuid } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { signedDownloadFor } from '@/server/services/documents';

/** A short-lived signed URL, issued only after RLS confirms the caller may read this document. Never stored or logged. */
export const GET = withTenant({ capability: 'document.read' }, async (_request, ctx, params) => {
  const id = uuid.safeParse(params.documentId);
  if (!id.success) throw problems.notFound();
  const doc = await dbCall(
    ctx.supabase
      .from('documents')
      .select('storage_path, file_name')
      .eq('id', id.data)
      .eq('corporation_id', ctx.corporationId)
      .eq('status', 'available')
      .maybeSingle(),
  );
  if (!doc) throw problems.notFound();
  const url = await signedDownloadFor(doc.storage_path, doc.file_name, 120);
  return json({ url, expiresInSeconds: 120 });
});
