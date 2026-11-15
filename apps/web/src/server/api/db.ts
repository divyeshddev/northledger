import { fromDbError, problems, type DbErrorLike } from './problem';

type Response = { data: unknown; error: DbErrorLike | null };

export interface DbCallOptions {
  /** Plain-language message when the write collides with a unique value (default: "That already exists."). */
  conflict?: string;
}

/**
 * Unwraps a Supabase response: returns the success `data` (typed from the query) or throws the mapped ApiProblem. The only
 * place a database error becomes an HTTP response.
 */
export async function dbCall<R extends Response>(
  request: PromiseLike<R>,
  options: DbCallOptions = {},
): Promise<Extract<R, { error: null }>['data']> {
  const res = await request;
  if (res.error) {
    const problem = fromDbError(res.error);
    throw options.conflict && problem.status === 409 && problem.code === 'conflict'
      ? problems.conflict(options.conflict)
      : problem;
  }
  return res.data as Extract<R, { error: null }>['data'];
}

/** A counted page: `{ data, count }` or the mapped ApiProblem. */
export async function dbPage<
  R extends { data: unknown; error: DbErrorLike | null; count: number | null },
>(
  request: PromiseLike<R>,
): Promise<{ data: NonNullable<Extract<R, { error: null }>['data']>; count: number }> {
  const res = await request;
  if (res.error) throw fromDbError(res.error);
  return {
    data: (res.data ?? []) as NonNullable<Extract<R, { error: null }>['data']>,
    count: res.count ?? 0,
  };
}
