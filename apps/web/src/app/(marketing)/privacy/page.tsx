import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';

export const metadata: Metadata = { title: 'Privacy policy (draft)', robots: { index: false } };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-4 py-16 md:px-8 md:py-20">
      <PageHeader eyebrow="Legal" title="Privacy policy" />
      <Alert tone="warning" role="status">
        <strong>Draft pending legal review.</strong> This page is a placeholder. It is not a binding
        document, and no one should rely on it. The final text will be written and reviewed by a
        lawyer before NorthLedger opens to customers.
      </Alert>
      <p className="max-w-prose text-sm text-muted-foreground">
        The final policy will describe what personal and financial information NorthLedger collects,
        where it is stored (the database and files in Canada, with each outside-Canada service
        named), who can see it, how long records are kept, and how to export or request deletion.
      </p>
    </div>
  );
}
