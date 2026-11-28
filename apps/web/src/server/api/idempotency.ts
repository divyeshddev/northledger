import 'server-only';
import { createHash } from 'node:crypto';
import { ApiProblem, problems } from './problem';
import { workflow } from '../services/workflows';

const KEY = /^[A-Za-z0-9._:-]{8,128}$/;
const MAX_BODY = 256 * 1024;

type Begin =
  | { state: 'new' }
  | { state: 'in_progress' }
  | { state: 'mismatch' }
  | { state: 'replay'; status: number; body: unknown };

/**
 * `Idempotency-Key` on a POST (docs/mobile/SYNC-AND-IDEMPOTENCY.md). The first call with a key runs the handler and stores
 * a 2xx JSON response; a retry with the same key and the same request replays it (header `Idempotent-Replayed: true`);
 * the same key with a different request is a 422; a twin that arrives while the first is still running is a 409.
 * Failures are not stored: the key is released so the client may retry for real. A 2xx whose body is not JSON replays as the same status with no body. Keys are per user and kept 24 hours.
 * Without the header nothing changes (endpoints that take a `clientRequestId` keep doing their own de-duplication).
 */
export async function withIdempotency(
  request: Request,
  userId: string,
  run: () => Promise<Response>,
): Promise<Response> {
  const key = request.headers.get('idempotency-key');
  if (request.method.toUpperCase() !== 'POST' || key === null) return run();
  if (!KEY.test(key))
    throw problems.invalid('The Idempotency-Key must be 8 to 128 letters, digits or . _ : -');

  const text = await request.clone().text();
  const url = new URL(request.url);
  const hash = createHash('sha256')
    .update(`${request.method}\n${url.pathname}${url.search}\n${text}`)
    .digest('hex');
  const begin = await workflow<Begin>('idempotency_begin', {
    p_user_id: userId,
    p_key: key,
    p_request_hash: hash,
  });
  if (begin.state === 'mismatch')
    throw new ApiProblem(
      422,
      'idempotency_key_reused',
      'This Idempotency-Key was already used for a different request.',
    );
  if (begin.state === 'in_progress')
    throw problems.conflict(
      'A request with this Idempotency-Key is still being processed. Try again shortly.',
    );
  if (begin.state === 'replay') {
    return new Response(begin.body === null ? null : JSON.stringify(begin.body), {
      status: begin.status,
      headers: { 'content-type': 'application/json', 'idempotent-replayed': 'true' },
    });
  }

  let res: Response;
  try {
    res = await run();
  } catch (e) {
    await workflow('idempotency_finish', {
      p_user_id: userId,
      p_key: key,
      p_response_status: 500,
      p_response_body: null,
    });
    throw e;
  }
  let body: unknown = null;
  const status = res.status;
  if (status >= 200 && status < 300) {
    const out = await res.clone().text();
    const json = res.headers.get('content-type')?.includes('json') && out.length <= MAX_BODY;
    if (json) body = JSON.parse(out); // a body that is not JSON (or too large) replays as the same status with no body
  }
  await workflow('idempotency_finish', {
    p_user_id: userId,
    p_key: key,
    p_response_status: status,
    p_response_body: body,
  });
  return res;
}
