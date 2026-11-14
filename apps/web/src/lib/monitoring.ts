/**
 * Error-monitoring boundary. Application code reports through this function only, so a
 * vendor (Sentry, decided in OQ-4: US region, scrubbed) can be attached later without
 * touching call sites. No vendor project exists yet (stop gate 4), so by default this is a
 * development console log and a no-op in production. Never pass financial figures or
 * personal data: report an error, a digest and a where-label.
 */
export interface ErrorContext {
  /** Where it happened, e.g. "app-error-boundary". Never user data. */
  where: string;
  digest?: string;
}
export type ErrorReporter = (error: Error, context: ErrorContext) => void;

let reporter: ErrorReporter = (error, context) => {
  if (process.env.NODE_ENV !== 'production') {
    console.error(`[monitoring:${context.where}]`, error.message, context.digest ?? '');
  }
};

export function setErrorReporter(next: ErrorReporter) {
  reporter = next;
}

export function reportError(error: Error, context: ErrorContext) {
  try {
    reporter(error, context);
  } catch {
    /* monitoring must never break the page */
  }
}
