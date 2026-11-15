import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DocumentsLibrary } from './documents-library';

export const metadata: Metadata = { title: 'Documents', robots: { index: false } };

export default function DocumentsPage() {
  return (
    <Suspense>
      <DocumentsLibrary />
    </Suspense>
  );
}
