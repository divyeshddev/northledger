import type { Metadata } from 'next';
import { SuppliersList } from './suppliers-list';

export const metadata: Metadata = { title: 'Suppliers', robots: { index: false } };

export default function SuppliersPage() {
  return <SuppliersList />;
}
