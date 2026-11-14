import { fromDbError, type DbErrorLike } from './problem';

type Response = { data: unknown; error: DbErrorLike | null };

/**
 * Unwraps a Supabase response: returns the success `data` (typed from the query) or throws the mapped ApiProblem. The only
 * place a database error becomes an HTTP response.
 */
export async function dbCall<R extends Response>(
  request: PromiseLike<R>,
): Promise<Extract<R, { error: null }>['data']> {
  const res = await request;
  if (res.error) throw fromDbError(res.error);
  return res.data as Extract<R, { error: null }>['data'];
}
