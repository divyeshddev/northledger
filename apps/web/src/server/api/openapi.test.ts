// @vitest-environment node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as validation from '@northledger/validation';
import { guardOf } from './guards';
import { buildClientSource, buildOpenApi, type RouteInfo } from './openapi';

const modules = import.meta.glob('../../app/api/v1/**/route.ts', { eager: true }) as Record<
  string,
  Record<string, unknown>
>;
const sources = import.meta.glob('../../app/api/v1/**/route.ts', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

const routes: RouteInfo[] = Object.entries(modules).flatMap(([file, mod]) => {
  const path =
    '/' +
    file
      .replace('../../app/api/v1/', '')
      .replace(/\/?route\.ts$/, '')
      .replace(/\[(\w+)\]/g, '{$1}');
  return METHODS.filter((m) => typeof mod[m] === 'function').map((method) => ({
    path: path === '/' ? '/' : path,
    method,
    guard: guardOf(mod[method])!,
    source: sources[file]!,
  }));
});

const { doc, ops } = buildOpenApi(routes, validation as unknown as Record<string, unknown>);
const docText = JSON.stringify(doc, null, 2) + '\n';
const clientText = buildClientSource(ops);
const root = resolve(process.cwd(), '../..');
const files = [
  [resolve(root, 'docs/api/openapi.json'), docText],
  [resolve(root, 'packages/api-client/src/operations.generated.ts'), clientText],
] as const;

describe('OpenAPI description of /api/v1 (generated from the routes)', () => {
  it('describes every route and method, with unique operation ids', () => {
    expect(ops.length).toBeGreaterThan(120);
    expect(new Set(ops.map((o) => o.operationId)).size).toBe(ops.length);
    for (const r of routes) expect(r.guard, `${r.method} ${r.path} has no guard`).toBeDefined();
  });

  it('every authenticated operation names its guard and, for tenant routes, a capability', () => {
    for (const o of ops) {
      if (o.guard === 'tenant') expect(o.capabilities.length, o.operationId).toBeGreaterThan(0);
    }
  });

  it('request schemas resolve to JSON Schema for the shared validation package', () => {
    const resolved = ops.filter((o) => o.body && o.body !== 'inline').length;
    expect(resolved).toBeGreaterThan(30);
    const post = (doc.paths as Record<string, Record<string, { requestBody?: unknown }>>)[
      '/corporations/{corporationId}/time-entries'
    ]!.post!;
    expect(post.requestBody).toBeDefined();
  });

  it('create endpoints take an Idempotency-Key header', () => {
    for (const o of ops.filter((x) => x.method === 'POST')) {
      const p = (doc.paths as Record<string, Record<string, { parameters: { name: string }[] }>>)[
        o.path
      ]!.post!;
      expect(
        p.parameters.some((x) => x.name === 'Idempotency-Key'),
        o.operationId,
      ).toBe(true);
    }
  });

  it.each(files)(
    'the committed file %s is up to date (UPDATE_OPENAPI=1 regenerates)',
    (file, text) => {
      if (process.env.UPDATE_OPENAPI === '1') {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      }
      expect(
        existsSync(file),
        `${file} is missing: run UPDATE_OPENAPI=1 pnpm --filter @northledger/web test openapi`,
      ).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(text);
    },
  );
});
