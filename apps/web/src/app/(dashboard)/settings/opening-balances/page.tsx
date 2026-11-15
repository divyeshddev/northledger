import type { Metadata } from 'next';
import { OpeningBalancesPage } from './opening-balances-page';

export const metadata: Metadata = { title: 'Opening balances', robots: { index: false } };

export default function Page() {
  return <OpeningBalancesPage />;
}
