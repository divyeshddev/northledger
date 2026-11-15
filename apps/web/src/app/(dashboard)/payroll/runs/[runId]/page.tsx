import type { Metadata } from 'next';
import { RunEditor } from './run-editor';

export const metadata: Metadata = { title: 'Payroll run', robots: { index: false } };

export default async function PayrollRunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  return <RunEditor runId={runId} />;
}
