import {
  Money as DomainMoney,
  formatMoney,
  type NegativeStyle,
  type MoneyLocale,
} from '@northledger/domain/money';
import { cn } from '@/lib/utils';

interface MoneyProps {
  /** A decimal string at cent precision, e.g. "1234.56". Never a JS number. */
  value: string;
  locale?: MoneyLocale;
  negative?: NegativeStyle;
  /** Colour negatives with the negative token (text + sign still carry the meaning). */
  tone?: 'none' | 'sign';
  /** Show the "$" symbol (default true). */
  symbol?: boolean;
  className?: string;
}

/**
 * The only way a financial figure is displayed. It formats a decimal string with the domain
 * `formatMoney`; it never computes or rounds. A value that is not a valid cent-precision
 * decimal string renders a visible error marker instead of a guess.
 */
export function Money({
  value,
  locale,
  negative,
  tone = 'none',
  symbol = true,
  className,
}: MoneyProps) {
  let text: string;
  let isNegative = false;
  try {
    const m = DomainMoney.parse(value);
    text = formatMoney(m, { locale, negative, symbol });
    isNegative = m.isNegative();
  } catch {
    return (
      <span
        className={cn('num text-negative', className)}
        title="This amount is not a valid dollar value."
      >
        Invalid amount
      </span>
    );
  }
  return (
    <span
      className={cn(
        'num whitespace-nowrap',
        tone === 'sign' && isNegative && 'text-negative',
        className,
      )}
    >
      {text}
    </span>
  );
}
