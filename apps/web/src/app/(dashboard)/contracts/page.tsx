import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ContractsList } from './contracts-list';

export const metadata: Metadata = { title: 'Contracts', robots: { index: false } };

export default function ContractsPage() {
  return (
    <Suspense>
      <ContractsList />
    </Suspense>
  );
}
