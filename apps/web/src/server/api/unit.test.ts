// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { assertSameOriginForCookieMutation } from './origin';
import { ApiProblem, fromDbError } from './problem';
import { safeNextPath } from '@/lib/safe-redirect';
import { buildCsp } from '@/lib/csp';

const req = (method: string, headers: Record<string, string> = {}) =>
  new Request('https://app.example/api/v1/x', { method, headers });

describe('CSRF origin check for cookie sessions', () => {
  it('lets reads through and exempts bearer tokens', () => {
    expect(() => assertSameOriginForCookieMutation(req('GET'), false)).not.toThrow();
    expect(() =>
      assertSameOriginForCookieMutation(req('POST', { 'sec-fetch-site': 'cross-site' }), true),
    ).not.toThrow();
  });
  it('accepts same-origin Fetch Metadata and refuses cross-site, same-site and missing evidence', () => {
    expect(() =>
      assertSameOriginForCookieMutation(req('POST', { 'sec-fetch-site': 'same-origin' }), false),
    ).not.toThrow();
    expect(() =>
      assertSameOriginForCookieMutation(req('POST', { 'sec-fetch-site': 'cross-site' }), false),
    ).toThrow(ApiProblem);
    expect(() =>
      assertSameOriginForCookieMutation(req('POST', { 'sec-fetch-site': 'same-site' }), false),
    ).toThrow(ApiProblem);
    expect(() => assertSameOriginForCookieMutation(req('DELETE'), false)).toThrow(ApiProblem);
  });
  it('falls back to Origin against Host', () => {
    expect(() =>
      assertSameOriginForCookieMutation(
        req('POST', { origin: 'https://app.example', host: 'app.example' }),
        false,
      ),
    ).not.toThrow();
    expect(() =>
      assertSameOriginForCookieMutation(
        req('POST', { origin: 'https://evil.example', host: 'app.example' }),
        false,
      ),
    ).toThrow(ApiProblem);
    expect(() =>
      assertSameOriginForCookieMutation(
        req('POST', { origin: 'not a url', host: 'app.example' }),
        false,
      ),
    ).toThrow(ApiProblem);
  });
});

describe('database errors become plain-language API errors', () => {
  it('maps known codes and never echoes SQL', () => {
    expect(fromDbError({ code: 'P0002', message: 'Not found.' })).toMatchObject({
      status: 404,
      code: 'not_found',
    });
    expect(fromDbError({ code: '28000', message: 'You need to sign in.' }).status).toBe(401);
    // ledger errors that a business route can reach (an opening-balance date): plain 409s, never 500s
    expect(fromDbError({ code: 'NL010', message: 'period locked' })).toMatchObject({
      status: 409,
      code: 'period_locked',
    });
    expect(fromDbError({ code: 'NL011', message: 'year closed' })).toMatchObject({
      status: 409,
      code: 'fiscal_year_closed',
    });
    expect(fromDbError({ code: 'NL012', message: 'no period' })).toMatchObject({
      status: 409,
      code: 'no_fiscal_period',
    });
    expect(
      fromDbError({ code: '42501', message: 'permission denied for table workspaces' }),
    ).toMatchObject({ status: 403, message: 'You do not have permission to do that.' });
    expect(
      fromDbError({
        code: '42501',
        message: 'You do not have permission to do that, or the workspace is read-only.',
      }).message,
    ).toContain('read-only');
    expect(
      fromDbError({ code: 'NL001', message: 'Confirm with your authenticator app' }),
    ).toMatchObject({ status: 403, code: 'mfa_required' });
    expect(fromDbError({ code: 'NL003', message: 'wait 24 hours' })).toMatchObject({
      status: 403,
      code: 'mfa_factor_too_new',
    });
    expect(fromDbError({ code: 'NL002', message: 'x' })).toMatchObject({
      status: 400,
      code: 'invalid_invitation',
    });
    const generic = fromDbError({
      code: '23514',
      message:
        'new row for relation "corporations" violates check constraint "corporations_business_number_check"',
    });
    expect(generic.status).toBe(400);
    expect(generic.message).not.toMatch(/relation|violates|constraint|corporations/);
    const unknown = fromDbError({
      code: 'XX000',
      message: 'relation "secret_table" does not exist at character 15',
    });
    expect(unknown).toMatchObject({ status: 500, code: 'internal_error' });
    expect(unknown.message).not.toContain('secret_table');
  });
});

describe('safe redirects', () => {
  it('accepts same-site paths only', () => {
    expect(safeNextPath('/dashboard')).toBe('/dashboard');
    expect(safeNextPath('/settings/team?x=1')).toBe('/settings/team?x=1');
    for (const bad of [
      '//evil.test',
      '/\\evil.test',
      '/%2f%2fevil.test',
      '/%5cevil.test',
      'https://evil.test',
      'javascript:alert(1)',
      '/%0d%0aSet-Cookie',
      '\u0000/x',
      'dashboard',
      '',
      null,
      undefined,
    ]) {
      expect(safeNextPath(bad as string | null | undefined), String(bad)).toBe('/dashboard');
    }
  });
});

describe('Content Security Policy', () => {
  const csp = buildCsp({ nonce: 'abc', supabaseUrl: 'https://proj.supabase.co/', dev: false });
  it('allows scripts only by nonce, blocks plugins and framing, and limits connections', () => {
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("connect-src 'self' https://proj.supabase.co");
    expect(csp).toContain('upgrade-insecure-requests');
  });
  it('allows eval only in development', () => {
    expect(buildCsp({ nonce: 'n', supabaseUrl: 'http://127.0.0.1:54421', dev: true })).toContain(
      "'unsafe-eval'",
    );
  });
});
