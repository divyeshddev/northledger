import type { Metadata } from 'next';
import { CreditNotesList } from './credit-notes-list';

export const metadata: Metadata = { title: 'Credit notes', robots: { index: false } };

export default function CreditNotesPage() {
  return <CreditNotesList />;
}
