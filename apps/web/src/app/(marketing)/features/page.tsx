import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/ui/badge';

export const metadata: Metadata = {
  title: 'Features',
  description:
    'What NorthLedger is being built to do for Canadian incorporated contractors. None of it is available yet.',
};

const groups = [
  {
    title: 'Clients, contracts and time',
    items: [
      'Client and contract records',
      'Hourly, daily and fixed-price billing',
      'A weekly time grid that feeds invoices',
    ],
  },
  {
    title: 'Invoicing',
    items: [
      'Invoices with a proposed GST/HST rate based on the client’s province, which you can override with a reason',
      'Credit notes and payment tracking',
      'PDF invoices you can send',
    ],
  },
  {
    title: 'Expenses and mileage',
    items: [
      'Receipt capture and expense records',
      'Business-use percentages and who paid',
      'Vehicle and mileage logs',
    ],
  },
  {
    title: 'Owner compensation',
    items: [
      'Salary records kept apart from dividends',
      'Dividend declarations and payments',
      'A shareholder loan statement',
    ],
  },
  {
    title: 'Reporting',
    items: [
      'Reports drawn from a double-entry ledger',
      'GST/HST worksheets',
      'An accountant-ready year-end package',
    ],
  },
  {
    title: 'Teams and access',
    items: [
      'Roles for owners, bookkeepers and accountants',
      'Access limited to chosen corporations',
      'Records isolated between corporations',
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-12 px-4 py-16 md:px-8 md:py-20">
      <PageHeader
        eyebrow="Features"
        title="What NorthLedger is being built to do"
        lead="This is the plan, not a product tour. None of these features is available yet, and this page will change as each one is built and tested."
      />
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {groups.map((g) => (
          <section
            key={g.title}
            className="flex flex-col gap-3 border-t border-border pt-5"
            aria-labelledby={g.title.replace(/\W+/g, '-')}
          >
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={g.title.replace(/\W+/g, '-')} className="t-section">
                {g.title}
              </h2>
              <StatusBadge tone="info">Planned</StatusBadge>
            </div>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
              {g.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
