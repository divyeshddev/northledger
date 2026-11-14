// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Money } from './money';
import { MoneyInput } from './money-input';

afterEach(cleanup);

describe('<Money>', () => {
  it('formats a decimal string with tabular numerals', () => {
    render(<Money value="1234.5" />);
    const el = screen.getByText('$1,234.50');
    expect(el.className).toContain('num');
  });
  it('uses a true minus sign for negatives', () => {
    render(<Money value="-5" />);
    expect(screen.getByText('−$5.00')).toBeTruthy();
  });
  it('shows a visible marker rather than guessing for unrounded or invalid values', () => {
    render(
      <>
        <Money value="12.345" />
        <Money value="abc" />
      </>,
    );
    expect(screen.getAllByText('Invalid amount')).toHaveLength(2);
  });
});

function Harness({ onError }: { onError?: (e: string | null) => void }) {
  const [v, setV] = React.useState('');
  return (
    <>
      <label htmlFor="m">Amount</label>
      <MoneyInput id="m" value={v} onValueChange={setV} onErrorChange={onError} />
      <output data-testid="out">{v}</output>
    </>
  );
}

describe('<MoneyInput>', () => {
  it('normalises typed text to a canonical decimal string on blur', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '$1,234.5' } });
    fireEvent.blur(input);
    expect(screen.getByTestId('out').textContent).toBe('1234.50');
    expect(input.value).toBe('1234.50');
  });
  it('reports, and does not round, extra decimals', () => {
    const onError = vi.fn();
    render(<Harness onError={onError} />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1.005' } });
    fireEvent.blur(input);
    expect(onError).toHaveBeenLastCalledWith('too_many_decimals');
    expect(screen.getByTestId('out').textContent).toBe('');
    expect(input.value).toBe('1.005');
  });
  it('clears a previously valid value when the text becomes invalid (no stale amount)', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12.50' } });
    fireEvent.blur(input);
    expect(screen.getByTestId('out').textContent).toBe('12.50');
    fireEvent.change(input, { target: { value: '12.505' } });
    fireEvent.blur(input);
    expect(screen.getByTestId('out').textContent).toBe('');
  });
  it('clears when emptied', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(screen.getByTestId('out').textContent).toBe('');
  });
});
