'use client';

import { OpeningBalancesForm } from '@/components/business/opening-balances-form';
import { PageIntro } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { todayIn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../../use-corporation';

export function OpeningBalancesPage() {
  const corp = useCorporation();
  const info = useApi<{ timezone: string }>(corp ? corp.path('') : null);
  if (!corp) return null;
  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Opening balances"
        lead="Where the corporation stood on the day you start keeping its books here: bank balances, money owed to you, GST/HST, and any shareholder loan. Your accountant can enter these for you."
      />
      {corp.can('report.read') ? (
        <OpeningBalancesForm
          corporationPath={corp.path}
          canEdit={corp.can('opening_balance.write')}
          allowPost
          canReadShareholders={corp.can('shareholder.read')}
          canReadBankAccounts={corp.can('bank_account.read')}
          today={todayIn(info.data?.timezone ?? 'America/Toronto')}
        />
      ) : (
        <Alert tone="info">
          Opening balances are visible to Owners, Admins, Bookkeepers and Accountants.
        </Alert>
      )}
    </div>
  );
}
