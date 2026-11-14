import { cn } from '@/lib/utils';

/**
 * The standing in-product notice required by the owner (OQ-23). Used in onboarding and the app footer now; later phases
 * place it on the GST/HST area, the year-end package and the footer of every export. The wording is the owner's.
 * It makes no claim of compliance or approval.
 */
export const RESPONSIBILITY_NOTICE =
  'You are responsible for your own filings and for verifying them with the government. Take advice from a certified CPA. NorthLedger facilitates the process and does not replace a CPA.';

export function ResponsibilityNotice({ className }: { className?: string }) {
  return (
    <p
      className={cn('text-xs leading-relaxed text-muted-foreground', className)}
      data-testid="responsibility-notice"
    >
      {RESPONSIBILITY_NOTICE}
    </p>
  );
}
