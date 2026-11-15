import type { Metadata } from 'next';
import { ContractDetail } from './contract-detail';

export const metadata: Metadata = { title: 'Contract', robots: { index: false } };

export default async function ContractPage({
  params,
}: {
  params: Promise<{ contractId: string }>;
}) {
  const { contractId } = await params;
  return <ContractDetail contractId={contractId} />;
}
