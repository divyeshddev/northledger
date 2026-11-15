'use client';

import { BankAccountsManager } from '@/components/business/bank-accounts-manager';
import { PageIntro } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { useCorporation } from '../../use-corporation';

export function BankAccountsPage() {
  const corp = useCorporation();
  if (!corp) return null;
  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Bank and card accounts"
        lead="The accounts the corporation uses. Records only: NorthLedger does not connect to your bank and never stores a full account number."
      />
      {corp.can('bank_account.read') ? (
        <BankAccountsManager corporationPath={corp.path} canEdit={corp.can('bank_account.write')} />
      ) : (
        <Alert tone="info">
          Account records are visible to Owners, Admins, Bookkeepers and Accountants.
        </Alert>
      )}
    </div>
  );
}
