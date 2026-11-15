import type { Metadata } from 'next';
import { ShareholderLoan } from './shareholder-loan';

export const metadata: Metadata = { title: 'Shareholder loan', robots: { index: false } };

export default function ShareholderLoanPage() {
  return <ShareholderLoan />;
}
