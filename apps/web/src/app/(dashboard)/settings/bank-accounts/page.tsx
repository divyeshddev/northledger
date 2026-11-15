import type { Metadata } from 'next';
import { BankAccountsPage } from './bank-accounts-page';

export const metadata: Metadata = { title: 'Bank accounts', robots: { index: false } };

export default function Page() {
  return <BankAccountsPage />;
}
