import type { Metadata } from 'next';
import { YearEnd } from './year-end';

export const metadata: Metadata = { title: 'Periods and year end', robots: { index: false } };

export default function YearEndPage() {
  return <YearEnd />;
}
