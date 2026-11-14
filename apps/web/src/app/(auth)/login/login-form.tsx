'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  loginSchema,
  totpCodeSchema,
  type LoginInput,
  type TotpCodeInput,
} from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api-fetch';
import { browserSupabase } from '@/lib/supabase/browser';
import { safeNextPath } from '@/lib/safe-redirect';

const googleEnabled = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_OAUTH === '1';

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('email not confirmed'))
    return 'Confirm your email address first. We sent you a link when you registered.';
  if (m.includes('invalid login') || m.includes('invalid credentials'))
    return 'The email or password is not correct.';
  if (m.includes('rate') || m.includes('too many'))
    return 'Too many attempts. Please wait a few minutes and try again.';
  return 'We could not sign you in. Please try again.';
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const [error, setError] = React.useState<string | null>(
    params.get('error') === 'link'
      ? 'That link has expired or was already used. Request a new one.'
      : null,
  );
  const [info, setInfo] = React.useState<string | null>(null);
  const [mfaFactor, setMfaFactor] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const login = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    defaultValues: { email: '', password: '' },
  });
  const totp = useForm<TotpCodeInput>({
    resolver: zodResolver(totpCodeSchema),
    defaultValues: { code: '' },
  });

  async function finish() {
    // Audit the sign-in for the verified caller; a failure to log must not lock the user out.
    await apiFetch('POST', '/auth/events', { event: 'sign_in' }).catch(() => undefined);
    router.replace(next);
    router.refresh();
  }

  async function onPassword(values: LoginInput) {
    setBusy(true);
    setError(null);
    setInfo(null);
    const supabase = browserSupabase();
    const { error: e } = await supabase.auth.signInWithPassword(values);
    if (e) {
      setBusy(false);
      setError(friendly(e.message));
      return;
    }
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const factor = factors?.totp.find((f) => f.status === 'verified');
      if (factor) {
        setMfaFactor(factor.id);
        setBusy(false);
        return;
      }
    }
    await finish();
  }

  async function onTotp(values: TotpCodeInput) {
    if (!mfaFactor) return;
    setBusy(true);
    setError(null);
    const { error: e } = await browserSupabase().auth.mfa.challengeAndVerify({
      factorId: mfaFactor,
      code: values.code,
    });
    if (e) {
      setBusy(false);
      setError(
        'That code is not correct or has expired. Enter the current code from your authenticator app.',
      );
      return;
    }
    await finish();
  }

  async function magicLink() {
    const email = login.getValues('email');
    if (!(await login.trigger('email'))) return;
    setBusy(true);
    setError(null);
    const { error: e } = await browserSupabase().auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    setBusy(false);
    // The same message whether or not the address has an account, so the form cannot be used to find accounts.
    if (e && /rate|too many/i.test(e.message))
      setError('Too many requests. Please wait a few minutes and try again.');
    else
      setInfo(
        'If that address has an account, we sent a sign-in link. It works once and expires soon.',
      );
  }

  async function google() {
    setBusy(true);
    await browserSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
  }

  if (mfaFactor) {
    return (
      <form noValidate onSubmit={totp.handleSubmit(onTotp)} className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground">
          Open your authenticator app and enter the 6-digit code for NorthLedger.
        </p>
        <Field id="code" label="Authentication code" error={totp.formState.errors.code?.message}>
          {(c) => (
            <Input
              {...c}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              {...totp.register('code')}
            />
          )}
        </Field>
        {error ? (
          <Alert tone="negative" role="alert">
            {error}
          </Alert>
        ) : null}
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? 'Checking…' : 'Verify and log in'}
        </Button>
      </form>
    );
  }

  return (
    <form noValidate onSubmit={login.handleSubmit(onPassword)} className="flex flex-col gap-5">
      <Field id="email" label="Email" error={login.formState.errors.email?.message}>
        {(c) => <Input {...c} type="email" autoComplete="email" {...login.register('email')} />}
      </Field>
      <Field id="password" label="Password" error={login.formState.errors.password?.message}>
        {(c) => (
          <Input
            {...c}
            type="password"
            autoComplete="current-password"
            {...login.register('password')}
          />
        )}
      </Field>
      {error ? (
        <Alert tone="negative" role="alert">
          {error}
        </Alert>
      ) : null}
      {info ? (
        <Alert tone="info" role="status">
          {info}
        </Alert>
      ) : null}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </Button>
      <div className="flex flex-col gap-3">
        <Button type="button" variant="outline" onClick={magicLink} disabled={busy}>
          Email me a sign-in link
        </Button>
        {googleEnabled ? (
          <Button type="button" variant="outline" onClick={google} disabled={busy}>
            Continue with Google
          </Button>
        ) : null}
      </div>
      <p className="text-sm">
        <Link
          href="/forgot-password"
          className="text-muted-foreground underline underline-offset-4 hover:text-foreground hover:no-underline"
        >
          Forgot your password?
        </Link>
      </p>
    </form>
  );
}
