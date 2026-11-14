import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';

export const metadata: Metadata = { title: 'Terms of service (draft)', robots: { index: false } };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-4 py-16 md:px-8 md:py-20">
      <PageHeader eyebrow="Legal" title="Terms of service" />
      <Alert tone="warning" role="status">
        <strong>Draft pending legal review.</strong> This page is a placeholder. It is not a binding
        document, and no one should rely on it. The final text will be written and reviewed by a
        lawyer before NorthLedger opens to customers.
      </Alert>
      <p className="max-w-prose text-sm text-muted-foreground">
        The final terms will set out the service, subscriptions, your responsibilities for your own
        filings, limits on what NorthLedger provides, and how either side can end the agreement.
      </p>
    </div>
  );
}
