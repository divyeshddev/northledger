import { z } from 'zod';
import type { GuardInfo } from './guards';

/**
 * Builds the OpenAPI 3.1 description of /api/v1 FROM THE ROUTE FILES (methods and guards from the loaded modules, request
 * schemas from the `parseJson` / `parseQuery` calls in the source), so it cannot drift from the code: openapi.test.ts fails
 * when the committed document differs. Response bodies are not described yet (only status codes and the Problem shape); that
 * gap is stated in docs/api/README.md.
 */
export interface RouteInfo {
  /** e.g. /corporations/{corporationId}/time-entries */
  path: string;
  method: string;
  guard: GuardInfo;
  source: string;
}

type Json = Record<string, unknown>;
type Registry = Record<string, unknown>;

const pascal = (s: string) =>
  s
    .split(/[-_]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');

export function operationIdOf(method: string, path: string): string {
  let segs = path.split('/').filter(Boolean);
  if (segs[0] === 'corporations' && segs[1]?.startsWith('{')) segs = segs.slice(2);
  const named = segs
    .filter((s) => !s.startsWith('{'))
    .map(pascal)
    .join('');
  const byId = segs.length > 0 && segs[segs.length - 1]!.startsWith('{') ? 'ById' : '';
  return `${method.toLowerCase()}${named || 'Corporation'}${byId}`;
}

/** Splits a route file at its `export const GET = ...` boundaries and finds the schema each method parses. */
export function schemaNames(source: string, method: string) {
  const re = /export const (GET|POST|PUT|PATCH|DELETE)\b/g;
  const marks: { m: string; at: number }[] = [];
  for (let r = re.exec(source); r; r = re.exec(source)) marks.push({ m: r[1]!, at: r.index });
  const i = marks.findIndex((x) => x.m === method);
  if (i < 0) return {};
  const chunk = source.slice(marks[i]!.at, marks[i + 1]?.at ?? source.length);
  return {
    body: /parseJson\(\s*request\s*,\s*(\w+)/.exec(chunk)?.[1],
    query: /parseQuery\(\s*request\s*,\s*(\w+)/.exec(chunk)?.[1],
  };
}

function jsonSchema(schema: unknown): Json | undefined {
  try {
    return z.toJSONSchema(schema as z.ZodType, { io: 'input', unrepresentable: 'any' }) as Json;
  } catch {
    return undefined;
  }
}

const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } },
});

export interface OperationSummary {
  operationId: string;
  method: string;
  path: string;
  guard: string;
  capabilities: readonly string[];
  /** Schema export names in @northledger/validation, or 'inline' when the route validates with a schema local to its file. */
  body?: string;
  query?: string;
  clientRequestId: boolean;
}

/** The documented success body when a response schema exists for the operation (validation `responseSchemas`). */
function successResponse(registry: Registry, operationId: string): Json {
  const all = registry.responseSchemas as Record<string, unknown> | undefined;
  const js = all?.[operationId] ? jsonSchema(all[operationId]) : undefined;
  return js
    ? { description: 'Success.', content: { 'application/json': { schema: js } } }
    : { description: 'Success.' };
}

export function buildOpenApi(routes: RouteInfo[], registry: Registry) {
  const paths: Record<string, Record<string, unknown>> = {};
  const ops: OperationSummary[] = [];
  const sorted = [...routes].sort((a, b) =>
    a.path === b.path ? a.method.localeCompare(b.method) : a.path.localeCompare(b.path),
  );
  for (const r of sorted) {
    const { body, query } = schemaNames(r.source, r.method);
    const operationId = operationIdOf(r.method, r.path);
    const parameters: Json[] = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    }));
    let clientRequestId = false;
    if (query) {
      const js = registry[query] ? jsonSchema(registry[query]) : undefined;
      const props = (js?.properties ?? {}) as Record<string, Json>;
      const required = new Set((js?.required ?? []) as string[]);
      for (const [name, schema] of Object.entries(props))
        parameters.push({ name, in: 'query', required: required.has(name), schema });
    }
    let requestBody: Json | undefined;
    if (body) {
      const js = registry[body] ? jsonSchema(registry[body]) : undefined;
      clientRequestId = Boolean((js?.properties as Json | undefined)?.clientRequestId);
      requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: js ?? { description: 'Validated by a schema local to the route file.' },
          },
        },
      };
    }
    if (r.method === 'POST')
      parameters.push({
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        description:
          'Makes a retry safe: the same key and request replays the first response (24 hours). See docs/mobile/SYNC-AND-IDEMPOTENCY.md.',
        schema: { type: 'string', minLength: 8, maxLength: 128 },
      });
    const kind = r.guard.kind;
    const op: Json = {
      operationId,
      tags: [
        r.path.split('/').filter((s) => s && !s.startsWith('{') && s !== 'corporations')[0] ??
          'corporations',
      ],
      'x-guard': kind,
      'x-capabilities': r.guard.capability ?? [],
      ...(kind === 'public' ? { security: [] } : { security: [{ bearerAuth: [] }] }),
      parameters,
      ...(requestBody ? { requestBody } : {}),
      responses: {
        [r.method === 'POST' ? '201' : '200']: successResponse(registry, operationId),
        '400': problem('The request is invalid.'),
        '401': problem('Not signed in.'),
        '403': problem('Signed in but not allowed.'),
        '404': problem('Not found (also returned for ids that are not yours).'),
        '409': problem('Conflict with the current state.'),
        '429': problem('Rate limited.'),
      },
    };
    (paths[r.path] ??= {})[r.method.toLowerCase()] = op;
    ops.push({
      operationId,
      method: r.method,
      path: r.path,
      guard: kind,
      capabilities: r.guard.capability ?? [],
      body: body ? (registry[body] ? body : 'inline') : undefined,
      query: query ? (registry[query] ? query : 'inline') : undefined,
      clientRequestId,
    });
  }
  const doc = {
    openapi: '3.1.0',
    info: {
      title: 'NorthLedger API',
      version: 'v1',
      description:
        'Generated from the route files (apps/web/src/server/api/openapi.test.ts). Authenticate with a Supabase access token: Authorization: Bearer <token>. Tenant ids in paths are requests, verified on the server (unknown or foreign ids are 404).',
    },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Problem: {
          type: 'object',
          required: ['code', 'message'],
          properties: {
            code: { type: 'string' },
            message: { type: 'string' },
            requestId: { type: 'string' },
            details: { type: 'object' },
          },
        },
      },
    },
    paths,
  };
  return { doc, ops };
}

/** The TypeScript the typed client is built from (packages/api-client/src/operations.generated.ts). */
export function buildClientSource(ops: OperationSummary[]): string {
  const lines: string[] = [
    '/* GENERATED by apps/web/src/server/api/openapi.test.ts (UPDATE_OPENAPI=1). Do not edit. */',
    "import type { z } from 'zod';",
    "import type * as v from '@northledger/validation';",
    '',
    'export const operations = {',
  ];
  for (const o of ops)
    lines.push(`  ${o.operationId}: { method: '${o.method}', path: '${o.path}' },`);
  lines.push('} as const;', '', 'export interface OperationTypes {');
  for (const o of ops) {
    const params = [...o.path.matchAll(/\{(\w+)\}/g)].map((m) => `${m[1]}: string`).join('; ');
    const t = (n?: string) =>
      !n ? 'never' : n === 'inline' ? 'unknown' : `z.input<typeof v.${n}>`;
    lines.push(
      `  ${o.operationId}: { params: ${params ? `{ ${params} }` : 'Record<never, never>'}; query: ${t(o.query)}; body: ${t(o.body)} };`,
    );
  }
  lines.push('}', '', 'export type OperationId = keyof typeof operations;', '');
  return lines.join('\n');
}
