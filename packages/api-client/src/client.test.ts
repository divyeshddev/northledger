import { describe, expect, it } from 'vitest';
import { ApiError, createApiClient } from './index';

describe('api client transport', () => {
  it('sends the bearer token to the versioned path', async () => {
    let seen: { url: string; auth: string | null } | undefined;
    const client = createApiClient({
      baseUrl: 'https://x.test/',
      getAccessToken: () => 'tok',
      fetch: async (url, init) => {
        seen = { url: String(url), auth: new Headers(init?.headers).get('authorization') };
        return new Response('{"ok":true}', { status: 200 });
      },
    });
    await expect(client.request('GET', '/ping')).resolves.toEqual({ ok: true });
    expect(seen).toEqual({ url: 'https://x.test/api/v1/ping', auth: 'Bearer tok' });
  });
  it('turns failures into ApiError with a plain message', async () => {
    const client = createApiClient({
      baseUrl: 'https://x.test',
      getAccessToken: () => undefined,
      fetch: async () => new Response('<html>', { status: 500 }),
    });
    await expect(client.request('GET', '/x')).rejects.toMatchObject({
      status: 500,
      message: 'Something went wrong. Please try again.',
    });
    await expect(client.request('GET', '/x')).rejects.toBeInstanceOf(ApiError);
  });
});
