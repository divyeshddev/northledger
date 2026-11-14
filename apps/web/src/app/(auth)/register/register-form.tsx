'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MIN_PASSWORD_LENGTH, registerSchema, type RegisterInput } from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { browserSupabase } from '@/lib/supabase/browser';

export function RegisterForm() {
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  async function onSubmit(v: RegisterInput) {
    setBusy(true);
    setError(null);
    const { error: e } = await browserSupabase().auth.signUp({
      email: v.email,
      password: v.password,
      options: {
        data: { full_name: v.fullName },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
      },
    });
    setBusy(false);
    if (e && /rate|too many/i.test(e.message))
      return setError('Too many attempts. Please wait a few minutes and try again.');
    if (e && /password/i.test(e.message))
      return setError(`Choose a stronger password (at least ${MIN_PASSWORD_LENGTH} characters).`);
    // Supabase answers the same way for a new and an existing address, so this page cannot be used to find accounts.
    setSentTo(v.email);
  }

  if (sentTo) {
    return (
      <Alert tone="info" role="status">
        Check your email. If {sentTo} can be registered, we sent a link to confirm the address. You
        can log in once it is confirmed.
      </Alert>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
      <Field id="fullName" label="Full name" error={errors.fullName?.message}>
        {(c) => <Input {...c} autoComplete="name" {...register('fullName')} />}
      </Field>
      <Field id="email" label="Email" error={errors.email?.message}>
        {(c) => <Input {...c} type="email" autoComplete="email" {...register('email')} />}
      </Field>
      <Field
        id="password"
        label="Password"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        error={errors.password?.message}
      >
        {(c) => (
          <Input {...c} type="password" autoComplete="new-password" {...register('password')} />
        )}
      </Field>
      <Field id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
        {(c) => (
          <Input
            {...c}
            type="password"
            autoComplete="new-password"
            {...register('confirmPassword')}
          />
        )}
      </Field>
      {error ? (
        <Alert tone="negative" role="alert">
          {error}
        </Alert>
      ) : null}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  );
}
