import { NextResponse } from 'next/server';
import { assertSameOriginForCookieMutation } from '@/server/api/origin';
import { logAuthEvent } from '@/server/services/audit-events';
import { createCookieClient } from '@/server/supabase/server-client';

/** POST only (a GET must never log anyone out), and only from this site. */
export async function POST(request: Request) {
  try {
    assertSameOriginForCookieMutation(request, false);
  } catch {
    return new NextResponse('Cross-site request blocked.', { status: 403 });
  }
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (sub) await logAuthEvent(sub, 'sign_out').catch(() => undefined);
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/login', new URL(request.url).origin), { status: 303 });
}
