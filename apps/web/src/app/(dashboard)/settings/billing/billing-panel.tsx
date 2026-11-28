'use client';

import * as React from 'react';
import { FormError } from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api-fetch';
import { useAction, useApi } from '@/lib/use-api';
import { useAppContext } from '../../app-context';

interface Billing {
  mode: 'free' | 'active' | 'lapsed';
  planKey: string;
  subscriptions: {
    status: string | null;
    planKey: string | null;
    interval: 'month' | 'year' | null;
    currentPeriodEnd: string | null;
    trialEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pastDueSince: string | null;
  }[];
  configured: boolean;
  offers: { plan: 'starter' | 'professional' | 'business'; interval: 'month' | 'year' }[];
}

const PLAN_NAMES: Record<string, string> = {
  free: 'Free',
  starter: 'Starter',
  professional: 'Professional',
  business: 'Business',
  accountant: 'Accountant',
};
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : null);

export function BillingPanel() {
  const { selectedWorkspaceId } = useAppContext();
  const base = `/workspaces/${selectedWorkspaceId}/billing`;
  const api = useApi<Billing>(base);
  const action = useAction();

  async function go(path: string, body?: unknown) {
    const res = await action.run(() => apiFetch<{ url: string }>('POST', `${base}${path}`, body));
    if (res?.url) window.location.assign(res.url);
  }

  return (
    <LoadState loading={api.loading} error={api.error} hasData={!!api.data} onRetry={api.reload}>
      {api.data ? (
        <div className="flex flex-col gap-6">
          <section aria-labelledby="plan-h" className="flex flex-col gap-2 rounded-lg border p-4">
            <h2 id="plan-h" className="text-sm font-semibold">
              Current plan
            </h2>
            <p className="flex items-center gap-2">
              <span className="text-lg font-medium">
                {PLAN_NAMES[api.data.planKey] ?? api.data.planKey}
              </span>
              <StatusBadge
                tone={
                  api.data.mode === 'lapsed'
                    ? 'negative'
                    : api.data.mode === 'active'
                      ? 'positive'
                      : 'neutral'
                }
              >
                {api.data.mode === 'lapsed'
                  ? 'Lapsed: read-only'
                  : api.data.mode === 'active'
                    ? 'Active'
                    : 'Free'}
              </StatusBadge>
            </p>
            {api.data.mode === 'lapsed' ? (
              <p className="text-sm text-muted-foreground">
                This workspace is read-only. You can read and export everything; renew to make
                changes again. Nothing has been deleted.
              </p>
            ) : null}
            {api.data.subscriptions.map((s, i) => (
              <p key={i} className="text-sm text-muted-foreground">
                Subscription: {s.status ?? 'syncing'}
                {s.interval ? ` · billed ${s.interval === 'month' ? 'monthly' : 'annually'}` : ''}
                {s.trialEnd && s.status === 'trialing' ? ` · trial ends ${day(s.trialEnd)}` : ''}
                {s.currentPeriodEnd
                  ? ` · ${s.cancelAtPeriodEnd ? 'ends' : 'renews'} ${day(s.currentPeriodEnd)}`
                  : ''}
                {s.pastDueSince ? ` · payment failed ${day(s.pastDueSince)}` : ''}
              </p>
            ))}
          </section>
          <FormError message={action.error} />
          {!api.data.configured ? (
            <p className="text-sm text-muted-foreground">
              Subscriptions are not available yet. Nothing here can charge you.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {api.data.subscriptions.length > 0 ? (
                <div>
                  <Button disabled={action.busy} onClick={() => go('/portal')}>
                    Manage billing
                  </Button>
                </div>
              ) : null}
              {api.data.offers.length === 0 ? (
                <p className="text-sm text-muted-foreground">No plans are on sale yet.</p>
              ) : (
                <ul className="flex flex-wrap gap-3">
                  {api.data.offers.map((o) => (
                    <li key={`${o.plan}-${o.interval}`}>
                      <Button
                        variant="outline"
                        disabled={action.busy}
                        onClick={() => go('/checkout', { plan: o.plan, interval: o.interval })}
                      >
                        {PLAN_NAMES[o.plan]} · {o.interval === 'month' ? 'monthly' : 'annual'}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      ) : null}
    </LoadState>
  );
}
