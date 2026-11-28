import type { Metadata } from 'next';
import { BillingPanel } from './billing-panel';

export const metadata: Metadata = { title: 'Billing', robots: { index: false } };

export default function BillingPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Billing</h1>
        <p className="text-sm text-muted-foreground">
          Your NorthLedger subscription. Only the workspace Owner can see this page. If a
          subscription lapses you can still read and export your records.
        </p>
      </div>
      <BillingPanel />
    </div>
  );
}
