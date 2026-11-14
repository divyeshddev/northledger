import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'NorthLedger pricing has not been announced.',
};

export default function PricingPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-4 py-16 md:px-8 md:py-20">
      <PageHeader
        eyebrow="Pricing"
        title="Pricing has not been set yet"
        lead="NorthLedger will be sold by subscription. Plans and prices will be published on this page before sign-up opens."
      />
      <p className="max-w-prose text-sm text-muted-foreground">
        There are no plans to compare and no prices to quote today, and we would rather say so than
        show placeholders.
      </p>
      <div>
        <Button asChild variant="outline">
          <Link href="/features">See what is planned</Link>
        </Button>
      </div>
    </div>
  );
}
