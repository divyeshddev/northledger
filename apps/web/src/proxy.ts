import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from '@/lib/csp';
import { safeNextPath } from '@/lib/safe-redirect';

/**
 * Next 16 proxy (formerly middleware). It (1) sets a per-request CSP nonce, (2) refreshes the Supabase session cookie
 * and (3) redirects signed-out visitors away from app pages. It is NOT the security boundary: every API route and every
 * database query re-verifies the caller (docs/security/TENANT-ISOLATION.md §2), because proxies can be bypassed.
 */
const PROTECTED = [
  '/dashboard',
  '/onboarding',
  '/setup',
  '/clients',
  '/contracts',
  '/time',
  '/suppliers',
  '/tasks',
  '/documents',
  '/invoices',
  '/receipts',
  '/credit-notes',
  '/expenses',
  '/shareholder-loan',
  '/mileage',
  '/payroll',
  '/dividends',
  '/gst-hst',
  '/year-end',
  '/reports',
  '/adjustments',
  '/settings',
  '/admin',
  '/invite',
];
const AUTH_PAGES = ['/login', '/register', '/forgot-password'];

const startsWith = (path: string, bases: string[]) =>
  bases.some((b) => path === b || path.startsWith(`${b}/`));

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const csp = buildCsp({ nonce, supabaseUrl, dev: process.env.NODE_ENV === 'development' });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const path = request.nextUrl.pathname;

  let signedIn = false;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (supabaseUrl && key) {
    const supabase = createServerClient(supabaseUrl, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers: requestHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    });
    // getClaims verifies the token (signature, expiry) and refreshes the cookie when it is about to expire.
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  }

  if (!signedIn && startsWith(path, PROTECTED)) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(safeNextPath(path + request.nextUrl.search))}`;
    const redirect = NextResponse.redirect(url);
    redirect.headers.set('content-security-policy', csp);
    return redirect;
  }
  if (signedIn && startsWith(path, AUTH_PAGES)) {
    const url = request.nextUrl.clone();
    url.pathname = safeNextPath(request.nextUrl.searchParams.get('next'));
    url.search = '';
    return NextResponse.redirect(url);
  }

  response.headers.set('content-security-policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      // pages only: not the API (it authenticates itself), static files, images or prefetches
      source:
        '/((?!api|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|offline\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
