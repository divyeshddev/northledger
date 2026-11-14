'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { totpCodeSchema, type TotpCodeInput } from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { browserSupabase } from '@/lib/supabase/browser';
import { useAppContext } from '../../app-context';

interface Enrolment {
  factorId: string;
  qrCode: string;
  secret: string;
}

export function SecuritySettings() {
  const { me } = useAppContext();
  const supabase = React.useMemo(() => browserSupabase(), []);
  const [factors, setFactors] = React.useState<
    { id: string; friendlyName?: string; status: string }[] | null
  >(null);
  const [enrolment, setEnrolment] = React.useState<Enrolment | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const form = useForm<TotpCodeInput>({
    resolver: zodResolver(totpCodeSchema),
    defaultValues: { code: '' },
  });

  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      setFactors(
        data?.all
          .filter((f) => f.factor_type === 'totp')
          .map((f) => ({
            id: f.id,
            friendlyName: f.friendly_name ?? undefined,
            status: f.status,
          })) ?? [],
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, version]);
  const refresh = () => setVersion((v) => v + 1);

  async function start() {
    setError(null);
    setMessage(null);
    // Remove an abandoned, unverified attempt first so a fresh code can be created.
    for (const f of factors ?? [])
      if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error: e } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
    });
    if (e || !data) return setError('We could not start the setup. Please try again.');
    setEnrolment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  }

  async function verify(v: TotpCodeInput) {
    if (!enrolment) return;
    setError(null);
    const { error: e } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrolment.factorId,
      code: v.code,
    });
    if (e) return setError('That code is not correct or has expired. Enter the current code.');
    setEnrolment(null);
    form.reset();
    setMessage('Authenticator app added. You will be asked for a code each time you log in.');
    refresh();
  }

  async function remove(id: string) {
    setError(null);
    const { error: e } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (e)
      return setError(
        'We could not remove it. Confirm with your authenticator app first, then try again.',
      );
    setMessage('Authenticator app removed.');
    refresh();
  }

  const verified = factors?.filter((f) => f.status === 'verified') ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Authenticator app (multi-factor sign-in)</CardTitle>
        <CardDescription>
          Required to transfer ownership or close a workspace. Recommended for every Owner and
          Accountant. This session is{' '}
          {me.user.aal === 'aal2'
            ? 'verified with your authenticator app'
            : 'signed in with a password only'}
          .
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <Alert tone="negative" role="alert">
            {error}
          </Alert>
        ) : null}
        {message ? (
          <Alert tone="info" role="status">
            {message}
          </Alert>
        ) : null}
        {factors === null ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {verified.map((f) => (
          <div key={f.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2">
              {f.friendlyName ?? 'Authenticator app'}{' '}
              <StatusBadge tone="positive">Active</StatusBadge>
            </span>
            <Button variant="destructive" size="sm" onClick={() => remove(f.id)}>
              Remove
            </Button>
          </div>
        ))}
        {factors !== null && verified.length === 0 && !enrolment ? (
          <div>
            <Button onClick={start}>Set up an authenticator app</Button>
          </div>
        ) : null}
        {enrolment ? (
          <form
            noValidate
            onSubmit={form.handleSubmit(verify)}
            className="flex max-w-sm flex-col gap-4"
          >
            <p className="text-sm">
              Scan this code with your authenticator app, or enter the key by hand, then type the
              6-digit code it shows.
            </p>
            {/* Supabase returns the QR code as an SVG data URI (allowed by the CSP img-src data:). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={enrolment.qrCode}
              alt="QR code for your authenticator app"
              width={176}
              height={176}
              className="rounded-md border border-border bg-white p-2"
            />
            <p className="text-xs break-all text-muted-foreground">Key: {enrolment.secret}</p>
            <Field
              id="code"
              label="Authentication code"
              error={form.formState.errors.code?.message}
            >
              {(c) => (
                <Input
                  {...c}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  {...form.register('code')}
                />
              )}
            </Field>
            <div className="flex gap-3">
              <Button type="submit">Verify and turn on</Button>
              <Button type="button" variant="ghost" onClick={() => setEnrolment(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
