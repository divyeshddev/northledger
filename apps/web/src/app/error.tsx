'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { reportError } from '@/lib/monitoring';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, { where: 'app-error-boundary', digest: error.digest });
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-lg flex-col items-start justify-center gap-4 px-4">
      <h1 className="t-page-title">Something went wrong</h1>
      <p className="text-muted-foreground">
        We could not show this page. Nothing you entered has been lost or changed. Try again, and if
        it keeps happening, come back in a little while.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
