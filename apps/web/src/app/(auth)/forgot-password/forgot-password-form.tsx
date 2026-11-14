'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { browserSupabase } from '@/lib/supabase/browser';

export function ForgotPasswordForm() {
  const [done, setDone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  async function onSubmit(v: ForgotPasswordInput) {
    setBusy(true);
    await browserSupabase().auth.resetPasswordForEmail(v.email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    // Always the same answer: the form must not reveal which addresses have accounts.
    setDone(true);
  }

  if (done) {
    return (
      <Alert tone="info" role="status">
        If that address has an account, we sent a reset link. It works once and expires soon.
      </Alert>
    );
  }
  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
      <Field id="email" label="Email" error={errors.email?.message}>
        {(c) => <Input {...c} type="email" autoComplete="email" {...register('email')} />}
      </Field>
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? 'Sending…' : 'Send reset link'}
      </Button>
    </form>
  );
}
