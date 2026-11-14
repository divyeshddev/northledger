'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/**
 * Interface only (Phase 1). Input is validated with the shared schema; nothing is sent anywhere, and the
 * form says so. Real authentication arrives in Phase 2.
 */
export function LoginForm() {
  const [unavailable, setUnavailable] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    defaultValues: { email: '', password: '' },
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(() => setUnavailable(true))}
      className="flex flex-col gap-5"
    >
      <Field id="email" label="Email" error={errors.email?.message}>
        {(c) => <Input {...c} type="email" autoComplete="email" {...register('email')} />}
      </Field>
      <Field id="password" label="Password" error={errors.password?.message}>
        {(c) => (
          <Input {...c} type="password" autoComplete="current-password" {...register('password')} />
        )}
      </Field>
      {unavailable ? (
        <Alert tone="warning" role="status">
          Sign-in is not available yet. Accounts are not open, and nothing you typed was sent or
          saved.
        </Alert>
      ) : null}
      <Button type="submit" size="lg">
        Log in
      </Button>
    </form>
  );
}
