import { NextResponse } from 'next/server';
import { safeNextPath } from '@/lib/safe-redirect';
import { createCookieClient } from '@/server/supabase/server-client';

/** Landing point of email links (confirmation, magic link, password reset) and OAuth: exchanges the one-time code. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeNextPath(url.searchParams.get('next'));
  if (code) {
    const supabase = await createCookieClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL('/login?error=link', url.origin));
}
