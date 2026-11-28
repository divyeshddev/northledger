export const API_VERSION = 'v1';

/** Error shape every /api/v1 failure will use. Messages are plain language, never SQL or stack traces. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  /** Returns the user's current access token, or undefined when signed out. */
  getAccessToken: () => Promise<string | undefined> | string | undefined;
  fetch?: typeof fetch;
}

/**
 * Low-level transport. It sends a bearer token and never a tenant id as fact: the server
 * resolves the tenant (CLAUDE.md §7). Endpoint functions will be generated on top of this.
 */
export function createApiClient({ baseUrl, getAccessToken, fetch: f = fetch }: ApiClientOptions) {
  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const token = await getAccessToken();
    const res = await f(`${baseUrl.replace(/\/$/, '')}/api/${API_VERSION}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let code = 'unknown_error';
      let message = 'Something went wrong. Please try again.';
      try {
        const data = (await res.json()) as { code?: string; message?: string };
        code = data.code ?? code;
        message = data.message ?? message;
      } catch {
        /* non-JSON error body: keep the generic message */
      }
      throw new ApiError(res.status, code, message);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  return { request };
}

export { createEndpoints, operations } from './endpoints';
export type { CallArgs, OperationId, OperationTypes } from './endpoints';
