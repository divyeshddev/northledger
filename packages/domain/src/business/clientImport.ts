/**
 * Client CSV import: parsing, column mapping and row checking. Pure functions, no I/O, so the web page, a mobile app and the tests
 * run the same code. The database repeats the same limits (its own CHECK constraints are the last line), so a preview that says
 * "ok" is a promise the import can keep.
 */

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 1_000_000;

export type ClientImportField =
  | 'name'
  | 'company_name'
  | 'email'
  | 'phone'
  | 'website'
  | 'billing_address_line1'
  | 'billing_address_line2'
  | 'billing_city'
  | 'billing_region'
  | 'billing_postal_code'
  | 'billing_country'
  | 'tax_identifier'
  | 'payment_terms_days'
  | 'province_for_tax'
  | 'notes';

export const CLIENT_IMPORT_FIELDS: readonly {
  field: ClientImportField;
  label: string;
  required?: boolean;
  aliases: string[];
}[] = [
  {
    field: 'name',
    label: 'Client name',
    required: true,
    aliases: ['name', 'client', 'client name', 'customer', 'customer name'],
  },
  {
    field: 'company_name',
    label: 'Company',
    aliases: ['company', 'company name', 'business', 'organization', 'organisation'],
  },
  { field: 'email', label: 'Email', aliases: ['email', 'e-mail', 'email address'] },
  { field: 'phone', label: 'Phone', aliases: ['phone', 'telephone', 'phone number', 'tel'] },
  { field: 'website', label: 'Website', aliases: ['website', 'web', 'url', 'site'] },
  {
    field: 'billing_address_line1',
    label: 'Address line 1',
    aliases: ['address', 'address 1', 'address line 1', 'street'],
  },
  {
    field: 'billing_address_line2',
    label: 'Address line 2',
    aliases: ['address 2', 'address line 2', 'suite', 'unit'],
  },
  { field: 'billing_city', label: 'City', aliases: ['city', 'town'] },
  {
    field: 'billing_region',
    label: 'Province / state',
    aliases: ['province', 'state', 'region', 'province/state'],
  },
  {
    field: 'billing_postal_code',
    label: 'Postal code',
    aliases: ['postal code', 'postal', 'zip', 'zip code', 'postcode'],
  },
  { field: 'billing_country', label: 'Country (2 letters)', aliases: ['country', 'country code'] },
  {
    field: 'tax_identifier',
    label: 'Tax / GST number',
    aliases: ['tax id', 'tax number', 'gst number', 'gst/hst number', 'business number', 'bn'],
  },
  {
    field: 'payment_terms_days',
    label: 'Payment terms (days)',
    aliases: ['terms', 'payment terms', 'payment terms days', 'net days'],
  },
  {
    field: 'province_for_tax',
    label: 'Tax province',
    aliases: ['tax province', 'province for tax'],
  },
  { field: 'notes', label: 'Notes', aliases: ['notes', 'note', 'comments', 'comment'] },
];

const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF, a leading byte-order mark. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') endField();
    else if (ch === '\n') endRow();
    else if (ch === '\r') {
      if (src[i + 1] === '\n') i += 1;
      endRow();
    } else field += ch;
    i += 1;
  }
  if (quoted)
    throw new Error('The file has a quote that is never closed. Check the file and try again.');
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** Guess which column feeds which field from the header names. A field with no matching header is left unmapped (null). */
export function suggestMapping(
  headers: readonly string[],
): Record<ClientImportField, number | null> {
  const norm = headers.map((h) => h.trim().toLowerCase().replace(/[_]+/g, ' '));
  const out = {} as Record<ClientImportField, number | null>;
  const used = new Set<number>();
  for (const f of CLIENT_IMPORT_FIELDS) {
    const idx = norm.findIndex((h, n) => !used.has(n) && f.aliases.includes(h));
    out[f.field] = idx >= 0 ? idx : null;
    if (idx >= 0) used.add(idx);
  }
  return out;
}

export type ImportRowStatus = 'ok' | 'error' | 'duplicate';
export interface ImportRow {
  /** 1-based line in the file, counting the header as line 1. */
  line: number;
  status: ImportRowStatus;
  values: Partial<Record<ClientImportField, string | number>>;
  problems: string[];
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const text = (
  v: string,
  max: number,
  label: string,
  problems: string[],
  min = 1,
): string | undefined => {
  const t = v.trim();
  if (t === '') return undefined;
  if (t.length < min || t.length > max)
    problems.push(`${label} must be ${min === 1 ? 'at most' : `${min} to`} ${max} characters.`);
  return t;
};

/**
 * Check every data row against the mapping. `existingNames` are the corporation's current client names, so a row that would repeat
 * one is shown as a duplicate (and skipped by the import) instead of failing. Rows after the 500th are reported by the caller.
 */
export function checkClientRows(
  dataRows: readonly (readonly string[])[],
  mapping: Record<ClientImportField, number | null>,
  existingNames: readonly string[],
): ImportRow[] {
  const seen = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return dataRows.map((cells, n) => {
    const get = (f: ClientImportField) => {
      const i = mapping[f];
      return i === null || i === undefined ? '' : (cells[i] ?? '');
    };
    const problems: string[] = [];
    const values: ImportRow['values'] = {};
    const put = (f: ClientImportField, v: string | number | undefined) => {
      if (v !== undefined) values[f] = v;
    };
    const name = text(get('name'), 200, 'Name', problems);
    if (name === undefined) problems.push('Name is required.');
    put('name', name);
    put('company_name', text(get('company_name'), 200, 'Company', problems));
    const email = text(get('email'), 254, 'Email', problems, 3);
    if (email !== undefined && !EMAIL.test(email)) problems.push('Email does not look valid.');
    put('email', email);
    put('phone', text(get('phone'), 40, 'Phone', problems, 3));
    const site = text(get('website'), 200, 'Website', problems);
    if (site !== undefined && !/^https?:\/\//i.test(site))
      problems.push('Website must start with http:// or https://.');
    put('website', site);
    put(
      'billing_address_line1',
      text(get('billing_address_line1'), 200, 'Address line 1', problems),
    );
    put(
      'billing_address_line2',
      text(get('billing_address_line2'), 200, 'Address line 2', problems),
    );
    put('billing_city', text(get('billing_city'), 100, 'City', problems));
    put('billing_region', text(get('billing_region'), 60, 'Province / state', problems));
    put('billing_postal_code', text(get('billing_postal_code'), 12, 'Postal code', problems));
    const country = get('billing_country').trim().toUpperCase();
    if (country !== '') {
      if (!/^[A-Z]{2}$/.test(country)) problems.push('Country must be a 2-letter code such as CA.');
      put('billing_country', country);
    }
    put('tax_identifier', text(get('tax_identifier'), 40, 'Tax number', problems));
    const terms = get('payment_terms_days').trim();
    if (terms !== '') {
      const t = Number(terms);
      if (!/^\d+$/.test(terms) || t > 365)
        problems.push('Payment terms must be a whole number of days from 0 to 365.');
      else put('payment_terms_days', t);
    }
    const prov = get('province_for_tax').trim().toUpperCase();
    if (prov !== '') {
      if (!PROVINCES.includes(prov))
        problems.push('Tax province must be a Canadian province code such as ON.');
      put('province_for_tax', prov);
    }
    put('notes', text(get('notes'), 4000, 'Notes', problems));

    let status: ImportRowStatus = problems.length > 0 ? 'error' : 'ok';
    if (status === 'ok' && name !== undefined) {
      const key = name.toLowerCase();
      if (seen.has(key)) status = 'duplicate';
      else seen.add(key);
    }
    return { line: n + 2, status, values, problems };
  });
}

/** The rows the import will send: only those that passed and are not duplicates. */
export const importableRows = (rows: readonly ImportRow[]) =>
  rows.filter((r) => r.status === 'ok').map((r) => r.values);
