import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { responsibilityNotice } from '@/lib/brand';

export const metadata: Metadata = {
  title: 'About',
  description: 'What NorthLedger is, who it is for, and what it does not do.',
};

export default function AboutPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-12 px-4 py-16 md:px-8 md:py-20">
      <PageHeader
        eyebrow="About"
        title="Calm, exact financial records for your corporation"
        lead="NorthLedger is a financial management service for Canadian incorporated contractors, starting with Ontario and Canadian dollars."
      />
      <div className="grid max-w-4xl gap-10 md:grid-cols-2">
        <section className="flex flex-col gap-3 border-t border-border pt-5">
          <h2 className="t-section">What it is</h2>
          <p className="text-sm text-muted-foreground">
            A recordkeeping and reporting platform: contracts, invoices, expenses, owner
            compensation and a double-entry ledger that every report reads from.
          </p>
        </section>
        <section className="flex flex-col gap-3 border-t border-border pt-5">
          <h2 className="t-section">What it is not</h2>
          <p className="text-sm text-muted-foreground">
            It is not a tax filing engine and it does not replace an accountant. Estimates, where
            they appear, will say they are estimates and name the rules they used.
          </p>
        </section>
      </div>
      <p className="max-w-3xl border-t border-border pt-5 text-sm text-muted-foreground">
        {responsibilityNotice}
      </p>
    </div>
  );
}
