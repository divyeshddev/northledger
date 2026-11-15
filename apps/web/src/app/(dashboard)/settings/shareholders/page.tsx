import type { Metadata } from 'next';
import { ShareholdersPage } from './shareholders-page';

export const metadata: Metadata = { title: 'Shareholders', robots: { index: false } };

export default function Page() {
  return <ShareholdersPage />;
}
