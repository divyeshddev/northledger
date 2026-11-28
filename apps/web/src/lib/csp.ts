/**
 * Content Security Policy (spec 22.4). Scripts: nonce + strict-dynamic, no inline script without the per-request nonce.
 * Styles keep 'unsafe-inline' because Radix, Sonner and react-day-picker inject style elements and attributes at run
 * time; style injection cannot run script, and exfiltration through CSS is bounded by img-src, font-src and connect-src
 * all being limited to this origin (DECISIONS D-58). `connect-src` names the Supabase origin the browser talks to.
 */
export function buildCsp({
  nonce,
  supabaseUrl,
  dev,
}: {
  nonce: string;
  supabaseUrl: string;
  dev: boolean;
}): string {
  let supabaseOrigin = '';
  try {
    supabaseOrigin = new URL(supabaseUrl).origin;
  } catch {
    /* no Supabase configured: connect-src stays 'self' */
  }
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin}` : ''}${dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Only when the app and Supabase are served over https: on a local http stack the upgrade would break Supabase calls.
    ...(!dev && supabaseOrigin.startsWith('https:') ? ['upgrade-insecure-requests'] : []),
  ];
  return directives.join('; ');
}
