import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CAPABILITIES,
  roleHas,
  type Capability,
  type MemberRole,
} from '@northledger/domain/permissions';
import { authenticate } from '../supabase/request-auth';
import type { Database } from '../supabase/database.types';
import { assertSameOriginForCookieMutation } from './origin';
import { ApiProblem, problems } from './problem';
import { enforceRateLimit, RATES, type RateSpec } from './rate-limit';
import { withIdempotency } from './idempotency';
import { problemResponse } from './respond';
import { uuid } from '@northledger/validation';

/**
 * Route guards. EVERY handler under app/api/v1 is created by exactly one of these wrappers; a test
 * (route-manifest.test.ts) fails the build when an exported handler is not, and when a public route is not listed in
 * PUBLIC_ROUTE_ALLOWLIST (docs/security/TENANT-ISOLATION.md §2 step 5).
 *
 *   withPublic     no authentication. Allowlisted by name (health check).
 *   withUser       a verified user; no tenant. Used for "me", creating a workspace, accepting an invitation.
 *   withWorkspace  verified user + an ACTIVE membership of the workspace named in the path (+ capability).
 *   withTenant     verified user + a corporation_members row for the corporation named in the path (+ capability).
 *
 * Ids from the URL, headers or body are REQUESTS: they are accepted only when the database confirms a membership row for
 * the verified caller, otherwise the answer is 404 (never 403), so ids cannot be enumerated. RLS is the second line.
 */
export const GUARD = Symbol.for('northledger.route-guard');
export type GuardKind = 'public' | 'user' | 'workspace' | 'tenant';

export const PUBLIC_ROUTE_ALLOWLIST = ['health', 'stripe-webhook', 'erasure-runner'] as const;
export type PublicRouteName = (typeof PUBLIC_ROUTE_ALLOWLIST)[number];

export type RouteHandler = (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

export interface GuardInfo {
  kind: GuardKind;
  name?: string;
  /** Capabilities that admit the caller (any one of them), for the OpenAPI document. */
  capability?: readonly Capability[];
}

export function guardOf(fn: unknown): GuardInfo | undefined {
  return typeof fn === 'function'
    ? ((fn as unknown as Record<symbol, unknown>)[GUARD] as GuardInfo | undefined)
    : undefined;
}

function tag(
  fn: RouteHandler,
  kind: GuardKind,
  name?: string,
  capability?: CapabilityRequirement,
): RouteHandler {
  const caps = capability === undefined ? undefined : ([] as Capability[]).concat(capability);
  Object.defineProperty(fn, GUARD, { value: { kind, name, capability: caps }, enumerable: false });
  return fn;
}

export interface UserContext {
  userId: string;
  email: string | null;
  aal: string;
  requestId: string;
  supabase: SupabaseClient<Database>;
  url: URL;
}
export interface WorkspaceContext extends UserContext {
  workspaceId: string;
  role: MemberRole;
  corporationScope: 'all' | 'selected';
}
export interface TenantContext extends UserContext {
  workspaceId: string;
  corporationId: string;
  role: MemberRole;
}

interface BaseOptions {
  rate?: RateSpec;
  /** Extra rate-limit scope (e.g. 'invite') so different actions have separate budgets. */
  rateKey?: string;
}

function requestIdOf(request: Request): string {
  const incoming = request.headers.get('x-request-id');
  return incoming && /^[A-Za-z0-9._-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
}

async function run(
  request: Request,
  requestId: string,
  fn: () => Promise<Response>,
): Promise<Response> {
  try {
    const res = await fn();
    res.headers.set('x-request-id', requestId);
    return res;
  } catch (e) {
    if (e instanceof ApiProblem) return problemResponse(e, requestId);
    // Never leak internals: log the class and request id only.
    console.error(
      JSON.stringify({ level: 'error', requestId, name: e instanceof Error ? e.name : 'unknown' }),
    );
    return problemResponse(problems.internal(), requestId);
  }
}

const isWrite = (request: Request) =>
  !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase());

async function authAndLimit(request: Request, requestId: string, opts: BaseOptions) {
  const auth = await authenticate(request);
  assertSameOriginForCookieMutation(request, auth.usedBearer);
  const spec = opts.rate ?? (isWrite(request) ? RATES.write : RATES.read);
  await enforceRateLimit(
    `u:${auth.userId}:${opts.rateKey ?? (isWrite(request) ? 'write' : 'read')}`,
    spec,
  );
  return auth;
}

type Handler<C> = (request: Request, ctx: C, params: Record<string, string>) => Promise<Response>;

export function withPublic(
  name: PublicRouteName,
  handler: (request: Request) => Promise<Response>,
): RouteHandler {
  return tag(
    async (request) => run(request, requestIdOf(request), () => handler(request)),
    'public',
    name,
  );
}

export function withUser(opts: BaseOptions, handler: Handler<UserContext>): RouteHandler {
  return tag(async (request, { params }) => {
    const requestId = requestIdOf(request);
    return run(request, requestId, async () => {
      const auth = await authAndLimit(request, requestId, opts);
      const routeParams = await params;
      return withIdempotency(request, auth.userId, () =>
        handler(
          request,
          {
            userId: auth.userId,
            email: auth.email,
            aal: auth.aal,
            requestId,
            supabase: auth.supabase,
            url: new URL(request.url),
          },
          routeParams,
        ),
      );
    });
  }, 'user');
}

type CapabilityRequirement = Capability | readonly Capability[] | undefined;

function holdsAny(
  role: MemberRole,
  req: CapabilityRequirement,
  scope?: 'all' | 'selected',
): boolean {
  if (req === undefined) return true;
  const list = (Array.isArray(req) ? req : [req]) as readonly Capability[];
  return list.some((c) => roleHas(role, c) && (!CAPABILITIES[c].workspaceLevel || scope === 'all'));
}

export function withWorkspace(
  opts: BaseOptions & { capability?: CapabilityRequirement },
  handler: Handler<WorkspaceContext>,
): RouteHandler {
  return tag(
    async (request, { params }) => {
      const requestId = requestIdOf(request);
      return run(request, requestId, async () => {
        const auth = await authAndLimit(request, requestId, opts);
        const parsedId = uuid.safeParse((await params).workspaceId);
        if (!parsedId.success) throw problems.notFound();
        const workspaceId = parsedId.data;
        // Tenant resolution: the caller's own ACTIVE membership of this workspace, read through RLS.
        const { data, error } = await auth.supabase
          .from('workspace_members')
          .select('role, corporation_scope')
          .eq('workspace_id', workspaceId)
          .eq('user_id', auth.userId)
          .eq('status', 'active')
          .maybeSingle();
        if (error) throw problems.internal();
        if (!data) throw problems.notFound();
        const role = data.role as MemberRole;
        const scope = data.corporation_scope as 'all' | 'selected';
        if (!holdsAny(role, opts.capability, scope)) throw problems.forbidden();
        const routeParams = await params;
        return withIdempotency(request, auth.userId, () =>
          handler(
            request,
            {
              userId: auth.userId,
              email: auth.email,
              aal: auth.aal,
              requestId,
              supabase: auth.supabase,
              url: new URL(request.url),
              workspaceId,
              role,
              corporationScope: scope,
            },
            routeParams,
          ),
        );
      });
    },
    'workspace',
    undefined,
    opts.capability,
  );
}

export function withTenant(
  opts: BaseOptions & { capability: CapabilityRequirement },
  handler: Handler<TenantContext>,
): RouteHandler {
  return tag(
    async (request, { params }) => {
      const requestId = requestIdOf(request);
      return run(request, requestId, async () => {
        const auth = await authAndLimit(request, requestId, opts);
        const parsedId = uuid.safeParse((await params).corporationId);
        if (!parsedId.success) throw problems.notFound();
        const corporationId = parsedId.data;
        // Tenant resolution: a corporation_members row for (this user, this corporation); RLS shows own rows only.
        const { data, error } = await auth.supabase
          .from('corporation_members')
          .select('workspace_id, role')
          .eq('corporation_id', corporationId)
          .eq('user_id', auth.userId)
          .maybeSingle();
        if (error) throw problems.internal();
        if (!data) throw problems.notFound();
        const role = data.role as MemberRole;
        if (!holdsAny(role, opts.capability)) throw problems.forbidden();
        const routeParams = await params;
        return withIdempotency(request, auth.userId, () =>
          handler(
            request,
            {
              userId: auth.userId,
              email: auth.email,
              aal: auth.aal,
              requestId,
              supabase: auth.supabase,
              url: new URL(request.url),
              workspaceId: data.workspace_id,
              corporationId,
              role,
            },
            routeParams,
          ),
        );
      });
    },
    'tenant',
    undefined,
    opts.capability,
  );
}
