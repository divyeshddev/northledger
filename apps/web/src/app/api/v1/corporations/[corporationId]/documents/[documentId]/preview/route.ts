import { withTenant } from '@/server/api/guards';
import { dbCall } from '@/server/api/db';
import { problems } from '@/server/api/problem';
import { idParam } from '@/server/api/validate';
import { isPreviewable } from '@northledger/domain/business';
import { downloadDocumentBytes } from '@/server/services/documents';

/**
 * Inline preview, same origin: the row is read through the caller's own RLS first (so the sensitive flag and tenant checks apply),
 * then the bytes are streamed with the content type STORED on the row, `nosniff` and a locked-down CSP. No signed URL leaves the
 * server and the page CSP does not need to allow Supabase for images or frames.
 */
export const GET = withTenant({ capability: 'document.read' }, async (_request, ctx, params) => {
  const doc = await dbCall(
    ctx.supabase
      .from('documents')
      .select('storage_path, file_name, content_type')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', idParam(params, 'documentId'))
      .in('status', ['available', 'archived'])
      .maybeSingle(),
  );
  if (!doc || !isPreviewable(doc.content_type)) throw problems.notFound();
  const bytes = await downloadDocumentBytes(doc.storage_path);
  return new Response(bytes as BodyInit, {
    headers: {
      'content-type': doc.content_type,
      'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.file_name)}`,
      'content-length': String(bytes.byteLength),
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
      'content-security-policy': "default-src 'none'; img-src 'self' data:; frame-ancestors 'self'",
    },
  });
});
