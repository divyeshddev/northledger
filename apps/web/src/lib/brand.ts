/**
 * Single place for brand strings (spec 3.1). The name "NorthLedger" is a working name:
 * domain and trademark availability have NOT been checked (OPEN-QUESTIONS OQ-16).
 */
export const brand = {
  name: 'NorthLedger',
  tagline: 'Your corporation deserves a better financial system.',
  description:
    'Manage contracts, invoices, expenses, compensation, and financial records from one secure workspace.',
  audience: 'Canadian incorporated contractors',
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
} as const;

/** Standing notice required by OQ-23. */
export const responsibilityNotice =
  'NorthLedger is a recordkeeping and reporting tool. You are responsible for your own filings and for verifying them with the government. Consult a certified CPA; NorthLedger facilitates the process and does not replace one.';
