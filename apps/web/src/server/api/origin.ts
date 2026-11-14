import { problems } from './problem';

/**
 * CSRF defence for cookie-authenticated mutations (Fable R1 M5). Bearer-token requests are exempt: a browser never
 * attaches an Authorization header on its own. Fetch Metadata (`Sec-Fetch-Site`) is preferred; `Origin` is the fallback.
 */
export function assertSameOriginForCookieMutation(request: Request, usedBearer: boolean): void {
  if (usedBearer) return;
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const site = request.headers.get('sec-fetch-site');
  if (site) {
    if (site === 'same-origin' || site === 'none') return;
    throw problems.csrf();
  }
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (origin && host) {
    try {
      if (new URL(origin).host === host) return;
    } catch {
      /* malformed Origin: fall through to refusal */
    }
  }
  throw problems.csrf();
}
