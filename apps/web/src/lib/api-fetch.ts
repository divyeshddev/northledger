/**
 * Same-origin calls to /api/v1 from the web app. The cookie session authenticates; `credentials: 'same-origin'` and the
 * browser's Sec-Fetch-Site header satisfy the server's CSRF check. Throws ApiError-like objects with the server's
 * plain-language message.
 */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Field-level messages from validation (`details.fields`), keyed by field name. */
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function apiFetch<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data:
    { code?: string; message?: string; details?: { fields?: Record<string, string> } } | undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok)
    throw new ApiRequestError(
      res.status,
      data?.code ?? 'unknown_error',
      data?.message ?? 'Something went wrong. Please try again.',
      data?.details?.fields ?? {},
    );
  return data as T;
}
