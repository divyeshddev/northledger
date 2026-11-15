import type { Metadata } from 'next';
import { ReceiptsList } from './receipts-list';

export const metadata: Metadata = { title: 'Receipts', robots: { index: false } };

export default function ReceiptsPage() {
  return <ReceiptsList />;
}
