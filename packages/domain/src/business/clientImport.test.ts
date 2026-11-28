import { describe, expect, it } from 'vitest';
import { checkClientRows, importableRows, parseCsv, suggestMapping } from './clientImport';

describe('parseCsv', () => {
  it('reads quoted fields, doubled quotes, embedded commas and newlines, CRLF, and a BOM', () => {
    const rows = parseCsv(
      '﻿name,notes\r\n"Acme, Inc.","said ""hi""\nsecond line"\r\nPlain,x\r\n\r\n',
    );
    expect(rows).toEqual([
      ['name', 'notes'],
      ['Acme, Inc.', 'said "hi"\nsecond line'],
      ['Plain', 'x'],
    ]);
  });
  it('refuses an unclosed quote', () => {
    expect(() => parseCsv('name\n"oops')).toThrow(/never closed/);
  });
  it('keeps a last row that has no trailing newline', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('suggestMapping', () => {
  it('maps common header spellings and leaves unknown columns alone', () => {
    const m = suggestMapping(['Customer Name', 'E-mail', 'Zip', 'Favourite colour']);
    expect(m.name).toBe(0);
    expect(m.email).toBe(1);
    expect(m.billing_postal_code).toBe(2);
    expect(m.phone).toBeNull();
  });
});

describe('checkClientRows', () => {
  const mapping = suggestMapping(['name', 'email', 'terms', 'province', 'country']);
  it('passes a clean row and normalises case for codes', () => {
    const [r] = checkClientRows([['Acme', 'a@b.co', '45', 'on', 'ca']], mapping, []);
    expect(r!.status).toBe('ok');
    expect(r!.values).toMatchObject({
      name: 'Acme',
      payment_terms_days: 45,
      billing_country: 'CA',
    });
  });
  it('names every problem in a bad row and numbers lines from the header', () => {
    const [r] = checkClientRows([['', 'nope', '400', 'XX', 'Canada']], mapping, []);
    expect(r!.line).toBe(2);
    expect(r!.status).toBe('error');
    expect(r!.problems).toEqual(
      expect.arrayContaining([
        'Name is required.',
        'Email does not look valid.',
        'Payment terms must be a whole number of days from 0 to 365.',
        'Country must be a 2-letter code such as CA.',
      ]),
    );
  });
  it('marks existing and repeated names as duplicates, ignoring case, and does not import them', () => {
    const rows = checkClientRows(
      [['Acme'], ['acme'], ['Newco'], ['NEWCO ']],
      suggestMapping(['name']),
      ['ACME'],
    );
    expect(rows.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'ok', 'duplicate']);
    expect(importableRows(rows)).toEqual([{ name: 'Newco' }]);
  });
  it('does not import a row with a problem', () => {
    const rows = checkClientRows([['Good'], ['Bad', 'x']], suggestMapping(['name', 'email']), []);
    expect(importableRows(rows)).toEqual([{ name: 'Good' }]);
  });
});
