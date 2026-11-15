import type { Metadata } from 'next';
import { Payroll } from './payroll';

export const metadata: Metadata = { title: 'Payroll', robots: { index: false } };

export default function PayrollPage() {
  return <Payroll />;
}
