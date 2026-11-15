import type { Metadata } from 'next';
import { AdjustmentForm } from './adjustment-form';

export const metadata: Metadata = { title: 'Adjusting entry', robots: { index: false } };

export default function AdjustmentsPage() {
  return <AdjustmentForm />;
}
