/** Document library rules (spec Part 16). */
export const DOCUMENT_TYPES = [
  'contract',
  'invoice',
  'receipt',
  'payroll',
  'corporate',
  'insurance',
  'tax',
  'bank_statement',
  'mileage',
  'other',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  contract: 'Contract',
  invoice: 'Invoice',
  receipt: 'Receipt',
  payroll: 'Payroll document',
  corporate: 'Corporate document',
  insurance: 'Insurance',
  tax: 'Tax record',
  bank_statement: 'Bank statement',
  mileage: 'Mileage document',
  other: 'Other',
};

export const MAX_TAGS = 20;
const TAG = /^[a-z0-9][a-z0-9 _-]{0,39}$/;

export interface NormalizedTags {
  tags: string[];
  rejected: string[];
}

/** Lower-cases, trims, de-duplicates and validates tags (the database CHECK allows exactly these). */
export function normalizeTags(input: readonly string[]): NormalizedTags {
  const tags: string[] = [];
  const rejected: string[] = [];
  for (const raw of input) {
    const t = raw.trim().toLowerCase();
    if (t === '') continue;
    if (!TAG.test(t)) rejected.push(raw);
    else if (!tags.includes(t)) tags.push(t);
  }
  if (tags.length > MAX_TAGS) {
    rejected.push(...tags.splice(MAX_TAGS));
  }
  return { tags, rejected };
}

/** Browsers can show these types in the preview pane. */
export function isPreviewable(contentType: string): boolean {
  return (
    contentType === 'application/pdf' || contentType === 'image/jpeg' || contentType === 'image/png'
  );
}
