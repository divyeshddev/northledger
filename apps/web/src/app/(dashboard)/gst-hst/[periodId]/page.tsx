import type { Metadata } from 'next';
import { Worksheet } from './worksheet';

export const metadata: Metadata = { title: 'GST/HST worksheet', robots: { index: false } };

export default async function WorksheetPage({ params }: { params: Promise<{ periodId: string }> }) {
  const { periodId } = await params;
  return <Worksheet periodId={periodId} />;
}
