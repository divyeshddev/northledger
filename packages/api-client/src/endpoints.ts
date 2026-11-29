import type { responseSchemas, ResponseOf } from '@northledger/validation';
import type { createApiClient } from './index';
import { operations, type OperationId, type OperationTypes } from './operations.generated';

type ResponseFor<K extends OperationId> = K extends keyof typeof responseSchemas
  ? ResponseOf<K>
  : unknown;
type Empty = Record<never, never>;
type Part<T, K extends string> = [T] extends [never] ? { [P in K]?: undefined } : { [P in K]?: T };
type HasKeys<T> = keyof T extends never ? false : true;

export type CallArgs<K extends OperationId> = (HasKeys<OperationTypes[K]['params']> extends true
  ? { params: OperationTypes[K]['params'] }
  : { params?: Empty }) &
  Part<OperationTypes[K]['query'], 'query'> &
  Part<OperationTypes[K]['body'], 'body'> & {
    /** Makes a POST safe to retry (an offline queue): the same key and request replays the first response. */
    idempotencyKey?: string;
  };

function expand(path: string, params: Record<string, string> = {}): string {
  return path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}".`);
    return encodeURIComponent(value);
  });
}

function queryString(query: Record<string, unknown> | undefined): string {
  if (!query) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query))
    if (v !== undefined && v !== null) sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/**
 * One typed method over every operation in the OpenAPI document. Request bodies and queries are typed from the shared Zod
 * schemas (`z.input`); the response type comes from `responseSchemas` in packages/validation where one exists (otherwise `unknown`, or the caller's `R`).
 */
export function createEndpoints(api: ReturnType<typeof createApiClient>) {
  return {
    call<K extends OperationId, R = ResponseFor<K>>(op: K, args: CallArgs<K>): Promise<R> {
      const { method, path } = operations[op];
      const a = args as {
        params?: Record<string, string>;
        query?: Record<string, unknown>;
        body?: unknown;
        idempotencyKey?: string;
      };
      return api.request<R>(
        method,
        `${expand(path, a.params)}${queryString(a.query)}`,
        a.body,
        a.idempotencyKey ? { 'idempotency-key': a.idempotencyKey } : {},
      );
    },
  };
}

export type { OperationId, OperationTypes };
export { operations };
