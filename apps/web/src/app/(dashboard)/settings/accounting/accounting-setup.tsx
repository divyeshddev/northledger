'use client';

import { PageIntro } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { useCorporation } from '../../use-corporation';
import { CategoriesSection } from './categories-section';
import { ChartSection } from './chart-section';
import { NumberingSection } from './numbering-section';

export function AccountingSetup() {
  const corp = useCorporation();
  if (!corp) return null;
  return (
    <div className="flex flex-col gap-10">
      <PageIntro
        title="Accounting setup"
        lead="Your chart of accounts, expense categories and invoice numbering. Categories and account names are labels for your own bookkeeping: they are not CRA rulings, and a category existing here does not make an expense deductible."
      />
      {corp.can('report.read') ? (
        <>
          <ChartSection />
          <CategoriesSection />
          <NumberingSection />
        </>
      ) : (
        <Alert tone="info">
          Accounting setup is visible to Owners, Admins, Bookkeepers and Accountants.
        </Alert>
      )}
    </div>
  );
}
