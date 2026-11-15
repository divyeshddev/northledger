import type { Metadata } from 'next';
import { TimeSheet } from './time-sheet';

export const metadata: Metadata = { title: 'Time', robots: { index: false } };

export default function TimePage() {
  return <TimeSheet />;
}
