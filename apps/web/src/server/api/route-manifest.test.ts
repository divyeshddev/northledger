// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { GUARD, PUBLIC_ROUTE_ALLOWLIST, guardOf } from './guards';

/**
 * "No API route returns data without passing tenant resolution" (docs/security/TENANT-ISOLATION.md §2 step 5).
 * Every file under src/app/api/v1 is imported; every exported HTTP method must have been created by one of the guard
 * wrappers, and a public (unauthenticated) route must be named in PUBLIC_ROUTE_ALLOWLIST. A new route that skips the
 * wrappers, exports a bare function, or is public without being allowlisted fails this test.
 */
const modules = import.meta.glob('../../app/api/v1/**/route.ts', { eager: true }) as Record<
  string,
  Record<string, unknown>
>;
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const ALLOWED_NON_HANDLER_EXPORTS = new Set(['dynamic', 'runtime', 'revalidate', 'maxDuration']);

describe('API route manifest', () => {
  const entries = Object.entries(modules);

  it('finds the routes (guards against a vacuous glob)', () => {
    expect(entries.length).toBeGreaterThanOrEqual(19);
  });

  it('every route file exports at least one HTTP handler', () => {
    for (const [file, mod] of entries) {
      expect(Object.keys(mod).filter((k) => METHODS.has(k)).length, file).toBeGreaterThan(0);
    }
  });

  it('every exported handler is created by withPublic, withUser, withWorkspace or withTenant', () => {
    for (const [file, mod] of entries) {
      for (const [name, value] of Object.entries(mod)) {
        if (ALLOWED_NON_HANDLER_EXPORTS.has(name)) continue;
        expect(METHODS.has(name), `${file}: unexpected export "${name}"`).toBe(true);
        const g = guardOf(value);
        expect(g, `${file}: ${name} is not wrapped by a route guard`).toBeDefined();
        expect(['public', 'user', 'workspace', 'tenant']).toContain(g!.kind);
      }
    }
  });

  it('public routes are exactly the allowlist', () => {
    const publicNames = new Set<string>();
    for (const [file, mod] of entries) {
      for (const value of Object.values(mod)) {
        const g = guardOf(value);
        if (g?.kind === 'public') {
          expect(
            PUBLIC_ROUTE_ALLOWLIST as readonly string[],
            `${file}: public route not allowlisted`,
          ).toContain(g.name);
          publicNames.add(g.name!);
        }
      }
    }
    expect([...publicNames].sort()).toEqual([...PUBLIC_ROUTE_ALLOWLIST].sort());
  });

  it('routes with a corporation or workspace id in the path use the tenant guards', () => {
    for (const [file, mod] of entries) {
      for (const [name, value] of Object.entries(mod)) {
        if (!METHODS.has(name)) continue;
        const kind = guardOf(value)!.kind;
        if (file.includes('[corporationId]')) expect(kind, `${file} ${name}`).toBe('tenant');
        else if (file.includes('[workspaceId]')) expect(kind, `${file} ${name}`).toBe('workspace');
      }
    }
  });

  it('a bare function is detected as unguarded (the test can fail)', () => {
    expect(guardOf(async () => new Response('x'))).toBeUndefined();
    expect(GUARD.description).toBe('northledger.route-guard');
  });
});
