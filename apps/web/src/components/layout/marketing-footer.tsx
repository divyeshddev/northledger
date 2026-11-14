import Link from 'next/link';
import { Logo } from './logo';
import { marketingNavigation } from '@/lib/navigation';
import { responsibilityNotice } from '@/lib/brand';

export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid w-full max-w-[1280px] gap-10 px-4 py-12 md:grid-cols-[2fr_1fr_1fr] md:px-8">
        <div className="flex max-w-prose flex-col gap-4">
          <Logo />
          <p className="text-sm text-muted-foreground">{responsibilityNotice}</p>
          <p className="t-meta">NorthLedger is in development. It is not yet available for use.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-col gap-2 text-sm">
          <p className="t-table-head pb-1">Product</p>
          {marketingNavigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-muted-foreground hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Legal" className="flex flex-col gap-2 text-sm">
          <p className="t-table-head pb-1">Legal (drafts)</p>
          <Link href="/privacy" className="text-muted-foreground hover:text-foreground">
            Privacy policy
          </Link>
          <Link href="/terms" className="text-muted-foreground hover:text-foreground">
            Terms of service
          </Link>
        </nav>
      </div>
    </footer>
  );
}
