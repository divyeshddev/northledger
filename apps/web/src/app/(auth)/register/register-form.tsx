'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MIN_PASSWORD_LENGTH, registerSchema, type RegisterInput } from '@northledger/validation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/** Interface only (Phase 1). Validates with the shared schema; creates no account and sends nothing. */
export function RegisterForm() {
  const [unavailable, setUnavailable] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(() => setUnavailable(true))}
      className="flex flex-col gap-5"
    >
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
      {unavailable ? (
        <Alert tone="warning" role="status">
          Registration is not available yet. No account was created, and nothing you typed was sent
          or saved.
        </Alert>
      ) : null}
      <Button type="submit" size="lg">
        Create account
      </Button>
    </form>
  );
}
