import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';

export const metadata: Metadata = { title: 'Contact', description: 'How to reach NorthLedger.' };

export default function ContactPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-4 py-16 md:px-8 md:py-20">
      <PageHeader
        eyebrow="Contact"
        title="Contact details are not published yet"
        lead="NorthLedger is not open to the public. A support address and a contact form will appear here when they exist and are monitored."
      />
      <p className="max-w-prose text-sm text-muted-foreground">
        We have not added a form that would collect your message and send it nowhere.
      </p>
    </div>
  );
}
