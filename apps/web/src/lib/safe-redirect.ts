/**
 * Post-sign-in redirects are the classic open-redirect hole (spec Part 22.4 "unsafe redirects"). Only a same-site
 * absolute PATH is accepted: it must start with a single "/" and may not smuggle a host ("//evil.test", "/\evil.test").
 */
export function safeNextPath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value) return fallback;
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[\u0000-\u001f]/.test(value)
  )
    return fallback;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return fallback;
  }
  // Re-check after decoding: %2f%2fevil.test, %5cevil.test and encoded control characters are refused too.
  if (decoded.startsWith('//') || decoded.includes('\\') || /[\u0000-\u001f]/.test(decoded))
    return fallback;
  try {
    const u = new URL(value, 'http://placeholder.invalid');
    if (u.host !== 'placeholder.invalid') return fallback;
    return u.pathname + u.search;
  } catch {
    return fallback;
  }
}
