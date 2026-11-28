import { createApiClient, createEndpoints } from '@northledger/api-client';
import { config } from './config';
import { auth, getAccessToken } from './session';

export const api = createEndpoints(createApiClient({ baseUrl: config.apiUrl, getAccessToken }));

/** Uploads a receipt to the signed upload the API issued (the server chose the path; the app cannot pick another). */
export async function uploadToSignedUrl(
  target: { path: string; token: string },
  file: { uri: string; contentType: string },
): Promise<void> {
  const blob = await (await fetch(file.uri)).blob();
  const { error } = await auth.storage
    .from('documents')
    .uploadToSignedUrl(target.path, target.token, blob, { contentType: file.contentType });
  if (error) throw new TypeError(error.message);
}
