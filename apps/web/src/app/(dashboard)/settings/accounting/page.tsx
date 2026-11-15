import type { Metadata } from 'next';
import { AccountingSetup } from './accounting-setup';

export const metadata: Metadata = { title: 'Accounting setup', robots: { index: false } };

export default function AccountingSetupPage() {
  return <AccountingSetup />;
}
