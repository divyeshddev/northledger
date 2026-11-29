import type { Metadata } from 'next';
import { SupportAccessPanel } from './support-access-panel';

export const metadata: Metadata = { title: 'Support access', robots: { index: false } };

export default function SupportAccessPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Support access</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          NorthLedger staff cannot see your records. If they need to look at your workspace they ask
          here, with a reason. Nothing happens until the Owner approves, access ends by itself
          (never later than 8 hours), and you can end it sooner. Every request and every look is
          listed below.
        </p>
      </div>
      <SupportAccessPanel />
    </div>
  );
}
