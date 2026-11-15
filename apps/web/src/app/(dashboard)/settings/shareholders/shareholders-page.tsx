'use client';

import { ShareholdersManager } from '@/components/business/shareholders-manager';
import { PageIntro } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { useApi } from '@/lib/use-api';
import { todayIn } from '@/lib/format';
import { useCorporation } from '../../use-corporation';

export function ShareholdersPage() {
  const corp = useCorporation();
  const info = useApi<{ timezone: string }>(corp ? corp.path('') : null);
  if (!corp) return null;
  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Shareholders"
        lead="Who owns the corporation. A shareholder is a record, not a name typed on each dividend; holdings are dated so a change in ownership keeps its history. This is not a minute book and not a legal opinion on ownership."
      />
      {corp.can('shareholder.read') ? (
        <ShareholdersManager
          corporationPath={corp.path}
          canEdit={corp.can('shareholder.write')}
          today={todayIn(info.data?.timezone ?? 'America/Toronto')}
        />
      ) : (
        <Alert tone="info">
          Shareholder records are visible to Owners, Admins and Accountants.
        </Alert>
      )}
    </div>
  );
}
