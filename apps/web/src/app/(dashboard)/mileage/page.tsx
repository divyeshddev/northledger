import type { Metadata } from 'next';
import { MileageManager } from './mileage-manager';

export const metadata: Metadata = { title: 'Mileage', robots: { index: false } };

export default function MileagePage() {
  return <MileageManager />;
}
