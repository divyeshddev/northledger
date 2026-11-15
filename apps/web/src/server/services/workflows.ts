import 'server-only';
import { privilegedClient } from '../supabase/privileged';
import { fromDbError } from '../api/problem';

/**
 * The ONLY door from the API to the ledger: workflow.* functions, called with the secret key and the verified actor. The
 * database re-verifies the actor's membership and capability (private.workflow_gate); the route has already checked the role.
 * Errors come back as the mapped ApiProblem (NL010 -> 409 and so on).
 */
export async function workflow<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const client = privilegedClient() as unknown as {
    schema: (s: string) => {
      rpc: (
        f: string,
        a: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
    };
  };
  const { data, error } = await client.schema('workflow').rpc(fn, args);
  if (error) throw fromDbError(error);
  return data as T;
}
