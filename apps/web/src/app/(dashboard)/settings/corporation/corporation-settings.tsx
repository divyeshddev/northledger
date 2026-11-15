'use client';

import {
  BusinessProfileForm,
  LegalForm,
  type CorporationRecord,
} from '@/components/business/corporation-forms';
import { TaxNotice, TaxSettings } from '@/components/business/tax-settings';
import { LoadState, PageIntro } from '@/components/data/state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { todayIn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useCorporation } from '../../use-corporation';

export function CorporationSettings() {
  const corp = useCorporation();
  const api = useApi<CorporationRecord>(corp ? corp.path('') : null);
  if (!corp) return null;
  const c = api.data;
  const today = todayIn(c?.timezone ?? 'America/Toronto');
  const canEdit = corp.can('corporation.legal_settings');
  return (
    <div className="flex flex-col gap-8">
      <PageIntro
        title="Corporation"
        lead="Legal details, business profile, and your GST/HST and payroll status over time."
      />
      <LoadState
        loading={api.loading}
        error={api.error}
        hasData={!!c}
        onRetry={api.reload}
        rows={4}
      >
        {c ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Legal details</CardTitle>
                <CardDescription>
                  As incorporated. These appear on your records and reports.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <LegalForm
                  corporation={c}
                  corporationPath={corp.path}
                  canEdit={canEdit}
                  onSaved={api.reload}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Business profile</CardTitle>
                <CardDescription>
                  Address, industry, website and reporting preference.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <BusinessProfileForm
                  corporation={c}
                  corporationPath={corp.path}
                  canEdit={corp.can('corporation.operational_settings')}
                  onSaved={api.reload}
                />
              </CardContent>
            </Card>
            <TaxNotice />
            <TaxSettings corporationPath={corp.path} canEdit={canEdit} today={today} />
          </>
        ) : null}
      </LoadState>
    </div>
  );
}
