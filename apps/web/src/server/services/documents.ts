import { createHash } from 'node:crypto';
import { MAX_DOCUMENT_BYTES } from '@northledger/validation';
import { privilegedClient } from '../supabase/privileged';
import { problems } from '../api/problem';

const BUCKET = 'documents';

const SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  'application/pdf': (b) =>
    b.length >= 5 && Buffer.from(b.subarray(0, 5)).toString('latin1') === '%PDF-',
  'image/jpeg': (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
};

/** Removes stored files by path (workspace erasure only). Throws when the bucket reports an error, so nothing is marked purged. */
export async function removeStoredFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await privilegedClient().storage.from(BUCKET).remove(paths);
  if (error) throw problems.unavailable();
}

/** The server mints the upload URL for the exact path the DATABASE generated after a tenant and capability check. */
export async function signedUploadFor(
  path: string,
): Promise<{ url: string; token: string; path: string }> {
  const { data, error } = await privilegedClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw problems.unavailable();
  return { url: data.signedUrl, token: data.token, path: data.path };
}

export async function signedDownloadFor(
  path: string,
  fileName: string,
  expiresInSeconds = 120,
): Promise<string> {
  const { data, error } = await privilegedClient()
    .storage.from(BUCKET)
    .createSignedUrl(path, expiresInSeconds, { download: fileName });
  if (error || !data) throw problems.notFound();
  return data.signedUrl;
}

export type UploadVerdict =
  { accepted: true; sha256: string; size: number } | { accepted: false; reason: string };

/**
 * Server-side validation of an uploaded object (never trusts the client's declared type): it must exist, be within the
 * size limit and start with the magic bytes of the declared content type. A rejected object is deleted.
 */
export async function verifyUploadedObject(
  path: string,
  declaredContentType: string,
): Promise<UploadVerdict> {
  const storage = privilegedClient().storage.from(BUCKET);
  const { data, error } = await storage.download(path);
  if (error || !data) return { accepted: false, reason: 'The file was not uploaded.' };
  const bytes = new Uint8Array(await data.arrayBuffer());
  let verdict: UploadVerdict;
  if (bytes.length === 0 || bytes.length > MAX_DOCUMENT_BYTES) {
    verdict = { accepted: false, reason: 'The file is empty or larger than 10 MB.' };
  } else if (!SIGNATURES[declaredContentType]?.(bytes)) {
    verdict = { accepted: false, reason: 'The file contents do not match the declared type.' };
  } else {
    verdict = {
      accepted: true,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      size: bytes.length,
    };
  }
  if (!verdict.accepted) await storage.remove([path]);
  return verdict;
}

export async function finalizeDocument(
  actorUserId: string,
  corporationId: string,
  documentId: string,
  verdict: UploadVerdict,
): Promise<void> {
  const { error } = await privilegedClient()
    .schema('workflow')
    .rpc('finalize_document', {
      p_actor_user_id: actorUserId,
      p_corporation_id: corporationId,
      p_document_id: documentId,
      p_accepted: verdict.accepted,
      p_sha256: verdict.accepted ? verdict.sha256 : undefined,
      p_file_size: verdict.accepted ? verdict.size : undefined,
    });
  if (error) throw error.code === 'P0002' ? problems.notFound() : problems.internal();
}

/** The bytes of a stored document, for the same-origin preview route (no signed URL leaves the server). */
export async function downloadDocumentBytes(path: string): Promise<Uint8Array> {
  const { data, error } = await privilegedClient().storage.from(BUCKET).download(path);
  if (error || !data) throw problems.notFound();
  return new Uint8Array(await data.arrayBuffer());
}
