'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/monitoring';

/** Last-resort boundary: replaces the root layout, so it must render its own <html> and avoid app components. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, { where: 'global-error-boundary', digest: error.digest });
  }, [error]);
  return (
    <html lang="en-CA">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          padding: '4rem 1.5rem',
          maxWidth: 560,
          margin: '0 auto',
          lineHeight: 1.5,
        }}
      >
        <h1 style={{ fontWeight: 400 }}>Something went wrong</h1>
        <p>We could not load NorthLedger. Nothing you entered has been lost or changed.</p>
        <button onClick={reset} style={{ padding: '0.6rem 1rem', fontSize: '1rem' }}>
          Try again
        </button>
      </body>
    </html>
  );
}
