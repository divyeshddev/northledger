import type { ReportContext } from './types';
import { REPORT_NOTES } from './types';

const NUMERIC = /^-?\d+(\.\d+)?$/;
/** RFC 4180 quoting. Text that a spreadsheet would run as a formula is prefixed with an apostrophe; numbers are left alone. */
export function csvCell(value: string | number | null | undefined): string {
  let s = value == null ? '' : String(value);
  if (!NUMERIC.test(s) && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** A CSV with a header block (corporation, period, basis, currency, generation time, notes) and then the table. */
export function reportToCsv(
  title: string,
  ctx: ReportContext,
  header: string[],
  rows: (string | number | null)[][],
): string {
  const meta: (string | null)[][] = [
    [title],
    ['Corporation', ctx.corporationName],
    ['Period', `${ctx.from} to ${ctx.to}`],
    ['Basis', ctx.basis],
    ['Currency', ctx.currency],
    ['Generated at', ctx.generatedAt],
    ...REPORT_NOTES.map((n) => ['Note', n]),
    [],
  ];
  return (
    [...meta, header, ...rows]
      .map((r) => (r as (string | null)[]).map((c) => csvCell(c)).join(','))
      .join('\r\n') + '\r\n'
  );
}
