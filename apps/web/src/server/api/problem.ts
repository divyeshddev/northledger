/**
 * The one error shape every /api/v1 failure uses: { code, message, requestId }. Messages are plain language and never
 * contain SQL, stack traces or secrets (CLAUDE.md §10.7). Database errors are mapped here and nowhere else.
 */
export class ApiProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiProblem';
  }
}

export const problems = {
  unauthenticated: () => new ApiProblem(401, 'unauthenticated', 'You need to sign in.'),
  forbidden: (message = 'You do not have permission to do that.') =>
    new ApiProblem(403, 'forbidden', message),
  /** 404, not 403: a caller must not learn which ids exist (TENANT-ISOLATION §1). */
  notFound: () => new ApiProblem(404, 'not_found', 'Not found.'),
  invalid: (message: string, details?: Record<string, unknown>) =>
    new ApiProblem(400, 'invalid_request', message, details),
  conflict: (message: string) => new ApiProblem(409, 'conflict', message),
  rateLimited: (retryAfterSeconds: number) =>
    new ApiProblem(429, 'rate_limited', 'Too many requests. Please wait a moment and try again.', {
      retryAfterSeconds,
    }),
  csrf: () =>
    new ApiProblem(
      403,
      'cross_site_request',
      'This request was blocked because it came from another site.',
    ),
  internal: () =>
    new ApiProblem(500, 'internal_error', 'Something went wrong on our side. Please try again.'),
  unavailable: () =>
    new ApiProblem(503, 'unavailable', 'The service is temporarily unavailable. Please try again.'),
};

export interface DbErrorLike {
  code?: string | null;
  message?: string | null;
}

/** Messages raised by our own SQL functions are written for people; only these SQLSTATEs may pass them through. */
const PASS_THROUGH = new Set([
  '28000',
  '40001',
  '42501',
  '22023',
  '23505',
  '54000',
  'NL001',
  'NL002',
  'NL003',
]);

export function fromDbError(error: DbErrorLike): ApiProblem {
  const code = error.code ?? '';
  const message = (error.message ?? '').slice(0, 300);
  switch (code) {
    case '28000':
      return problems.unauthenticated();
    case 'P0002':
      return problems.notFound();
    case '42501':
      // "permission denied for table ..." is Postgres speaking; ours reads "You do not have permission...".
      return problems.forbidden(
        /^permission denied|row-level security|must be owner/i.test(message) ? undefined : message,
      );
    case 'NL001':
      return new ApiProblem(
        403,
        'mfa_required',
        message || 'Confirm with your authenticator app to do this.',
      );
    case 'NL003':
      return new ApiProblem(
        403,
        'mfa_factor_too_new',
        message || 'This is available 24 hours after an authenticator app is added.',
      );
    case 'NL010':
      return new ApiProblem(
        409,
        'period_locked',
        'That date falls in a locked period. Ask the Owner or Accountant to unlock it, or choose another date.',
      );
    case 'NL011':
      return new ApiProblem(
        409,
        'fiscal_year_closed',
        'That date falls in a closed fiscal year. Reopen the year first, or choose another date.',
      );
    case 'NL012':
      return new ApiProblem(
        409,
        'no_fiscal_period',
        'There is no fiscal period for that date yet. Choose a date in the current or next fiscal year.',
      );
    case 'NL013':
      return new ApiProblem(
        409,
        'entry_not_balanced',
        'The figures on this document do not add up, so it was not posted. Reload it and try again.',
      );
    case '40001':
      return problems.conflict(
        message || 'This record was changed by someone else. Reload it and try again.',
      );
    case 'NL002':
      return new ApiProblem(400, 'invalid_invitation', 'This invitation is not valid.');
    case '23505':
      return problems.conflict(
        PASS_THROUGH.has(code) && message ? message : 'That already exists.',
      );
    case '54000':
      return new ApiProblem(409, 'limit_reached', message);
    case '22023':
      return problems.invalid(message || 'Some of the values are not allowed.');
    case '23P01':
      return problems.conflict('These dates overlap an existing record.');
    case '23503':
    case '23514':
    case '22P02':
    case '22007':
    case '22008':
    case '22001':
      return problems.invalid('Some of the values are not allowed. Check them and try again.');
    default:
      return problems.internal();
  }
}
