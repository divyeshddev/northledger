'use client';

import * as React from 'react';
import { parseMoneyInput } from '@northledger/domain/money';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type MoneyInputError = 'invalid' | 'too_many_decimals';

export const moneyInputMessages: Record<MoneyInputError, string> = {
  invalid: 'Enter an amount like 1,234.50.',
  too_many_decimals: 'Amounts have at most two decimal places. Nothing is rounded for you.',
};

interface MoneyInputProps extends Omit<
  React.ComponentProps<'input'>,
  'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode'
> {
  /** Canonical decimal string ("1234.50") or "" when empty. */
  value: string;
  /** Called with the canonical decimal string, or "" when cleared. Called on blur, once parsed. */
  onValueChange: (value: string) => void;
  /** Called when the text cannot be turned into an amount (null clears the error). The committed value is also cleared to "". */
  onErrorChange?: (error: MoneyInputError | null) => void;
}

/**
 * Text field for amounts. Typed text is parsed by the domain `parseMoneyInput` on blur and shown in
 * canonical form. Over-precise input is reported, never rounded. Uses type="text" with a decimal
 * keyboard so commas and "$" can be typed (type="number" would reject them and use floats).
 */
export function MoneyInput({
  value,
  onValueChange,
  onErrorChange,
  className,
  onBlur,
  ...props
}: MoneyInputProps) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = draft ?? value;

  function commit(text: string) {
    const result = parseMoneyInput(text);
    if (result.ok) {
      const canonical = result.value.toString();
      setDraft(null);
      onErrorChange?.(null);
      onValueChange(canonical);
    } else if (result.reason === 'empty') {
      setDraft(null);
      onErrorChange?.(null);
      onValueChange('');
    } else {
      // Clear the committed value so a form can never submit a stale amount beside a visible error.
      onErrorChange?.(result.reason);
      onValueChange('');
    }
  }

  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
      >
        $
      </span>
      <Input
        {...props}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        className={cn('num pl-7 text-right', className)}
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          commit(e.target.value);
          onBlur?.(e);
        }}
      />
    </div>
  );
}
