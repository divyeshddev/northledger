import Link from 'next/link';
import { ArrowRight, BookOpenCheck, FileText, Landmark, Lock, Receipt, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { brand } from '@/lib/brand';

const highlights = [
  {
    icon: FileText,
    title: 'Contracts and invoices',
    text: 'Track each client contract, bill by the hour or by the period, and see what has been paid.',
  },
  {
    icon: Receipt,
    title: 'Expenses and receipts',
    text: 'Capture receipts, record who paid, and keep business and personal spending apart.',
  },
  {
    icon: Users,
    title: 'Owner compensation',
    text: 'Keep salary and dividends separate, with a shareholder loan account that stays honest.',
  },
  {
    icon: Landmark,
    title: 'GST/HST records',
    text: 'Collected tax and recoverable credits are tracked as what they are: money owed and money recoverable.',
  },
  {
    icon: BookOpenCheck,
    title: 'A real ledger underneath',
    text: 'Every figure traces back to double-entry records, so reports and your accountant see the same numbers.',
  },
  {
    icon: Lock,
    title: 'Built for private data',
    text: 'Each corporation’s records are isolated from every other, with roles for the people you invite.',
  },
];

export default function HomePage() {
  return (
    <>
      <section className="border-b border-border">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-4 py-20 md:px-8 md:py-28">
          <p className="t-table-head">{brand.audience}</p>
          <h1 className="t-hero max-w-4xl text-[2.25rem] md:text-[3.75rem] md:leading-[1.04]">
            Your corporation deserves a better financial system.
          </h1>
          <p className="t-lead max-w-2xl text-muted-foreground">{brand.description}</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button asChild size="lg">
              <Link href="/features">
                See what is planned <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/about">How it is meant to work</Link>
            </Button>
          </div>
          <p className="t-meta max-w-xl">
            NorthLedger is in development and is not yet open for sign-up. Nothing on this site
            shows real customer data.
          </p>
        </div>
      </section>

      <section
        className="mx-auto w-full max-w-[1280px] px-4 py-16 md:px-8 md:py-20"
        aria-labelledby="highlights"
      >
        <h2 id="highlights" className="t-section pb-10">
          What it is being built to do
        </h2>
        <ul className="grid gap-x-10 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {highlights.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex flex-col gap-3 border-t border-border pt-5">
              <Icon aria-hidden className="size-5 text-muted-foreground" />
              <h3 className="font-medium">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-t border-border bg-card">
        <div className="mx-auto grid w-full max-w-[1280px] gap-8 px-4 py-16 md:grid-cols-2 md:px-8 md:py-20">
          <div className="flex flex-col gap-4">
            <h2 className="t-section">Recordkeeping, not tax filing</h2>
            <p className="text-muted-foreground">
              NorthLedger helps you keep clear, complete records and produce reports your accountant
              can use. It does not file returns for you and it does not replace a certified CPA.
            </p>
          </div>
          <div className="flex flex-col gap-4">
            <h2 className="t-section">Ontario first, in Canadian dollars</h2>
            <p className="text-muted-foreground">
              The first version is designed around Ontario incorporated contractors and CAD. Other
              provinces and currencies come later, and each rate or rule will name its source and
              the date it was checked.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-[1280px] flex-col items-start gap-5 px-4 py-16 md:px-8 md:py-20">
        <h2 className="t-section">Pricing</h2>
        <p className="max-w-prose text-muted-foreground">
          Pricing has not been set. It will be published here before sign-up opens.
        </p>
        <Button asChild variant="outline">
          <Link href="/pricing">Pricing page</Link>
        </Button>
      </section>
    </>
  );
}
