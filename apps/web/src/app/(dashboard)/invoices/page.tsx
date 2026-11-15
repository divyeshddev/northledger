import type { Metadata } from 'next';
import { InvoicesList } from './invoices-list';

export const metadata: Metadata = { title: 'Invoices', robots: { index: false } };

export default function InvoicesPage() {
  return <InvoicesList />;
}
