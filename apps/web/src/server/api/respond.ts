import type { ApiProblem } from './problem';

export function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return Response.json(body, {
    status: init.status ?? 200,
    headers: { 'cache-control': 'no-store', ...init.headers },
  });
}

export function problemResponse(problem: ApiProblem, requestId: string): Response {
  const headers: Record<string, string> = {
    'cache-control': 'no-store',
    'x-request-id': requestId,
  };
  const retry = problem.details?.retryAfterSeconds;
  if (typeof retry === 'number') headers['retry-after'] = String(retry);
  return Response.json(
    {
      code: problem.code,
      message: problem.message,
      requestId,
      ...(problem.details && !('retryAfterSeconds' in problem.details)
        ? { details: problem.details }
        : {}),
    },
    { status: problem.status, headers },
  );
}
