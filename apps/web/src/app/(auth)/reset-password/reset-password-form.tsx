'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  MIN_PASSWORD_LENGTH,
  resetPasswordSchema,
  type ResetPasswordInput,
} from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { browserSupabase } from '@/lib/supabase/browser';

export function ResetPasswordForm() {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  async function onSubmit(v: ResetPasswordInput) {
    setBusy(true);
    const { error: e } = await browserSupabase().auth.updateUser({ password: v.password });
    setBusy(false);
    if (e)
      return setError(
        'We could not change the password. Choose a different one, or request a new link.',
      );
    router.replace('/dashboard');
    router.refresh();
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
      <Field
        id="password"
        label="New password"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        error={errors.password?.message}
      >
        {(c) => (
          <Input {...c} type="password" autoComplete="new-password" {...register('password')} />
        )}
      </Field>
      <Field
        id="confirmPassword"
        label="Confirm new password"
        error={errors.confirmPassword?.message}
      >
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
        {busy ? 'Saving…' : 'Save password'}
      </Button>
    </form>
  );
}
