import { describe, expect, it, vi } from 'vitest';
import { createApiClient, createEndpoints, operations } from './index';

describe('typed endpoints', () => {
  it('expands path parameters, sends the query and an Idempotency-Key, and a bearer token', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 'x' }), { status: 201 }));
    const api = createApiClient({ baseUrl: 'https://x.test/', getAccessToken: () => 'tok', fetch });
    const e = createEndpoints(api);
    await e.call('postTimeEntries', {
      params: { corporationId: 'c1' },
      body: {
        contractId: '8b0e3b1e-1111-4111-8111-111111111111',
        date: '2026-01-02',
        quantity: '1.5',
        unit: 'hours',
        billable: true,
      },
      idempotencyKey: 'key-00000001',
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x.test/api/v1/corporations/c1/time-entries');
    expect((init.headers as Record<string, string>)['idempotency-key']).toBe('key-00000001');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    await e.call('getTimeEntries', {
      params: { corporationId: 'c1' },
      query: { limit: 10, updatedSince: '2026-01-01T00:00:00Z' },
    });
    expect((fetch.mock.calls[1] as unknown as [string])[0]).toContain(
      '?limit=10&updatedSince=2026-01-01T00%3A00%3A00Z',
    );
  });

  it('knows every operation by method and path', () => {
    expect(operations.getMe).toEqual({ method: 'GET', path: '/me' });
    expect(Object.keys(operations).length).toBeGreaterThan(120);
  });
});
