'use client';

import * as React from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Textarea, inputClasses } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Reads every named field of a form as trimmed strings ("" when empty). */
export function formValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of new FormData(form).entries()) if (typeof v === 'string') out[k] = v.trim();
  return out;
}

type Common = {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  className?: string;
};

export function TextField({
  name,
  label,
  hint,
  error,
  className,
  ...input
}: Common & Omit<React.ComponentProps<'input'>, 'name' | 'className'>) {
  return (
    <Field id={`f-${name}`} label={label} hint={hint} error={error} className={className}>
      {(c) => <Input {...c} name={name} {...input} />}
    </Field>
  );
}

export function AreaField({
  name,
  label,
  hint,
  error,
  className,
  ...area
}: Common & Omit<React.ComponentProps<'textarea'>, 'name' | 'className'>) {
  return (
    <Field id={`f-${name}`} label={label} hint={hint} error={error} className={className}>
      {(c) => <Textarea {...c} name={name} {...area} />}
    </Field>
  );
}

export function SelectField({
  name,
  label,
  hint,
  error,
  className,
  options,
  placeholder,
  ...select
}: Common &
  Omit<React.ComponentProps<'select'>, 'name' | 'className'> & {
    options: readonly { value: string; label: string }[];
    placeholder?: string;
  }) {
  return (
    <Field id={`f-${name}`} label={label} hint={hint} error={error} className={className}>
      {(c) => (
        <select {...c} name={name} className={cn(inputClasses)} {...select}>
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function CheckField({
  name,
  label,
  hint,
  ...input
}: { name: string; label: string; hint?: string } & Omit<
  React.ComponentProps<'input'>,
  'name' | 'type'
>) {
  const id = `f-${name}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex min-h-6 items-center gap-2 text-sm">
        <input id={id} type="checkbox" name={name} className="size-4 accent-primary" {...input} />
        {label}
      </label>
      {hint ? <p className="t-meta pl-6">{hint}</p> : null}
    </div>
  );
}

export function FormActions({
  busy,
  submitLabel,
  busyLabel = 'Saving…',
  onCancel,
  extra,
}: {
  busy: boolean;
  submitLabel: string;
  busyLabel?: string;
  onCancel?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-end">
      {extra}
      {onCancel ? (
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      ) : null}
      <Button type="submit" disabled={busy}>
        {busy ? busyLabel : submitLabel}
      </Button>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <Alert tone="negative" role="alert">
      {message}
    </Alert>
  ) : null;
}

/** Empty string → undefined, so an optional field the user left blank is simply not sent. */
export const blankToUndefined = (v: string | undefined) =>
  v === undefined || v === '' ? undefined : v;
/** Empty string → null, so clearing a field on an edit clears it in the record. */
export const blankToNull = (v: string | undefined) => (v === undefined || v === '' ? null : v);
export const toInt = (v: string | undefined): number | null =>
  v === undefined || v === '' ? null : Number(v);
