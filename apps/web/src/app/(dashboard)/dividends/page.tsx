import type { Metadata } from 'next';
import { Dividends } from './dividends';

export const metadata: Metadata = { title: 'Dividends', robots: { index: false } };

export default function DividendsPage() {
  return <Dividends />;
}
