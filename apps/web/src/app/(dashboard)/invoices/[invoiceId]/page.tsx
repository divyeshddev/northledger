import type { Metadata } from 'next';
import { InvoiceDetail } from './invoice-detail';

export const metadata: Metadata = { title: 'Invoice', robots: { index: false } };

export default function InvoicePage() {
  return <InvoiceDetail />;
}
