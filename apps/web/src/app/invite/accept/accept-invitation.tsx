'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { apiFetch, ApiRequestError } from '@/lib/api-fetch';

export function AcceptInvitation({ email }: { email: string | null }) {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('POST', '/invitations/accept', { token });
      router.replace('/dashboard');
      router.refresh();
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof ApiRequestError ? e.message : 'Something went wrong. Please try again.',
      );
    }
  }

  if (!/^[0-9a-f]{64}$/.test(token))
    return (
      <Alert tone="negative" role="alert">
        This invitation link is not valid.
      </Alert>
    );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        You are signed in as <strong>{email}</strong>. The invitation only works for the email
        address it was sent to.
      </p>
      {error ? (
        <Alert tone="negative" role="alert">
          {error}
        </Alert>
      ) : null}
      <div>
        <Button onClick={accept} disabled={busy}>
          {busy ? 'Joining…' : 'Join the workspace'}
        </Button>
      </div>
    </div>
  );
}
