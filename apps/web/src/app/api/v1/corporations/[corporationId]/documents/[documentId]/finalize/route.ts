import { uuid } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withTenant } from '@/server/api/guards';
import { problems } from '@/server/api/problem';
import { json } from '@/server/api/respond';
import { finalizeDocument, verifyUploadedObject } from '@/server/services/documents';

/** Step 3: the server inspects the uploaded bytes (type, size, hash) and only then marks the document available. */
export const POST = withTenant({ capability: 'document.write' }, async (_request, ctx, params) => {
  const id = uuid.safeParse(params.documentId);
  if (!id.success) throw problems.notFound();
  const doc = await dbCall(
    ctx.supabase
      .from('documents')
      .select('id, storage_path, content_type, status')
      .eq('id', id.data)
      .eq('corporation_id', ctx.corporationId)
      .eq('status', 'pending')
      .maybeSingle(),
  );
  if (!doc) throw problems.notFound();
  const verdict = await verifyUploadedObject(doc.storage_path, doc.content_type);
  await finalizeDocument(ctx.userId, ctx.corporationId, doc.id, verdict);
  if (!verdict.accepted) throw problems.invalid(verdict.reason);
  return json({ id: doc.id, status: 'available' });
});
