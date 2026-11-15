'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import type {
  onboardingProgress,
  OnboardingStepKey,
  OnboardingStepStatus,
} from '@northledger/domain/business';
import { BankAccountsManager } from '@/components/business/bank-accounts-manager';
import {
  BusinessProfileForm,
  type CorporationRecord,
} from '@/components/business/corporation-forms';
import { OpeningBalancesForm } from '@/components/business/opening-balances-form';
import { ShareholdersManager } from '@/components/business/shareholders-manager';
import { TaxNotice, TaxSettings } from '@/components/business/tax-settings';
import {
  FormActions,
  FormError,
  SelectField,
  TextField,
  formValues,
} from '@/components/data/forms';
import { LoadState } from '@/components/data/state';
import { Alert } from '@/components/ui/alert';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/api-fetch';
import { todayIn } from '@/lib/format';
import { useAction, useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useAppContext } from '../app-context';
import { ClientForm } from '../clients/client-form';
import { ContractForm } from '../contracts/contract-form';
import { useCorporation } from '../use-corporation';

type Progress = ReturnType<typeof onboardingProgress>;

const STEPS = [
  { title: 'About you', keys: [] as OnboardingStepKey[] },
  { title: 'Your business', keys: ['profile', 'shareholders'] as OnboardingStepKey[] },
  { title: 'Financial settings', keys: ['tax', 'banks'] as OnboardingStepKey[] },
  {
    title: 'Get started',
    keys: ['first_client', 'first_contract', 'opening_balances'] as OnboardingStepKey[],
  },
  { title: 'All set', keys: [] as OnboardingStepKey[] },
];
const TIMEZONES = [
  'America/St_Johns',
  'America/Halifax',
  'America/Toronto',
  'America/Winnipeg',
  'America/Regina',
  'America/Edmonton',
  'America/Vancouver',
  'America/Whitehorse',
];

/**
 * The guided setup (spec 7.2, 7.3). Every step after the corporation exists can be skipped and resumed later: progress is read
 * from the records themselves plus the steps the person marked done or skipped, and the current step is in the address.
 */
export function SetupWizard() {
  const corp = useCorporation();
  const router = useRouter();
  const search = useSearchParams();
  const step = Math.min(Math.max(Number(search.get('step') ?? '1') || 1, 1), STEPS.length);
  const info = useApi<CorporationRecord>(corp ? corp.path('') : null);
  const progress = useApi<Progress>(
    corp && corp.can('corporation.operational_settings') ? corp.path('/onboarding') : null,
  );
  const mark = useAction();
  if (!corp) return null;
  if (!corp.can('corporation.operational_settings')) {
    return (
      <Alert tone="info">
        Only an Owner or Admin sets up a corporation.{' '}
        <Link href="/dashboard" className="underline underline-offset-4">
          Back to the dashboard
        </Link>
      </Alert>
    );
  }
  const today = todayIn(info.data?.timezone ?? 'America/Toronto');
  const go = (n: number) => router.replace(`/setup?step=${n}`);
  const statusOf = (k: OnboardingStepKey): OnboardingStepStatus =>
    progress.data?.steps.find((s) => s.key === k)?.status ?? 'open';
  const current = STEPS[step - 1]!;

  async function skip(keys: OnboardingStepKey[]) {
    const open = keys.filter((k) => statusOf(k) === 'open');
    const ok = await mark.run(async () => {
      for (const k of open)
        await apiFetch('PUT', corp!.path('/onboarding'), { step: k, state: 'skipped' });
      return true;
    });
    if (ok) {
      progress.reload();
      go(step + 1);
    }
  }
  const badge = (k: OnboardingStepKey) => {
    const s = statusOf(k);
    return (
      <StatusBadge tone={s === 'done' ? 'positive' : s === 'skipped' ? 'neutral' : 'info'}>
        {s === 'done' ? 'Done' : s === 'skipped' ? 'Skipped' : 'To do'}
      </StatusBadge>
    );
  };
  const section = (
    k: OnboardingStepKey,
    title: string,
    description: string,
    body: React.ReactNode,
  ) => (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {badge(k)}
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Set up {corp.corporationName}</h1>
        <p className="text-sm text-muted-foreground">
          A few questions so your records start in the right shape. Everything here is optional and
          you can come back to it from the dashboard.
        </p>
      </div>
      <nav aria-label="Setup progress">
        <ol className="flex flex-wrap gap-2">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                aria-current={i + 1 === step ? 'step' : undefined}
                onClick={() => go(i + 1)}
                className={cn(
                  'inline-flex min-h-9 items-center gap-2 rounded-pill border px-3 text-sm pointer-coarse:min-h-11',
                  i + 1 === step
                    ? 'border-foreground bg-foreground text-background'
                    : 'border-border-strong text-muted-foreground hover:bg-muted',
                )}
              >
                <span aria-hidden className="num text-xs">
                  {i + 1 < step ||
                  (s.keys.length > 0 && s.keys.every((k) => statusOf(k) !== 'open')) ? (
                    <Check className="size-3.5" />
                  ) : (
                    i + 1
                  )}
                </span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
        <p className="t-meta pt-2" aria-live="polite">
          Step {step} of {STEPS.length}
          {progress.data
            ? ` · ${progress.data.doneCount} of ${progress.data.total} setup items done`
            : ''}
        </p>
      </nav>
      <FormError message={mark.error} />
      <LoadState
        loading={info.loading}
        error={info.error}
        hasData={!!info.data}
        onRetry={info.reload}
        rows={3}
      >
        {info.data ? (
          <div className="flex flex-col gap-6">
            {step === 1 ? <AboutYou /> : null}
            {step === 2 ? (
              <>
                {section(
                  'profile',
                  'Business profile',
                  'Address, industry, website and reporting preference.',
                  <BusinessProfileForm
                    corporation={info.data}
                    corporationPath={corp.path}
                    canEdit
                    onSaved={() => {
                      info.reload();
                      progress.reload();
                    }}
                    submitLabel="Save"
                  />,
                )}
                {section(
                  'shareholders',
                  'Shareholders',
                  'Name, share class and ownership percentage.',
                  <ShareholdersManager
                    corporationPath={corp.path}
                    canEdit
                    today={today}
                    onChanged={progress.reload}
                  />,
                )}
              </>
            ) : null}
            {step === 3 ? (
              <>
                <TaxNotice />
                {section(
                  'tax',
                  'GST/HST and payroll',
                  'Registration, accounting method, filing frequency and payroll account status.',
                  <TaxSettings
                    corporationPath={corp.path}
                    canEdit
                    today={today}
                    onChanged={progress.reload}
                  />,
                )}
                {section(
                  'banks',
                  'Bank and card accounts',
                  'Name, type and last four digits only.',
                  <BankAccountsManager
                    corporationPath={corp.path}
                    canEdit
                    onChanged={progress.reload}
                  />,
                )}
              </>
            ) : null}
            {step === 4 ? (
              <>
                {section(
                  'first_client',
                  'Your first client',
                  'Add someone you work for. More come later from Clients.',
                  statusOf('first_client') === 'done' ? (
                    <p className="text-sm">
                      You have added a client.{' '}
                      <Link href="/clients" className="underline underline-offset-4">
                        See your clients
                      </Link>
                    </p>
                  ) : (
                    <ClientForm
                      corporationPath={corp.path}
                      onCancel={() => undefined}
                      onSaved={() => progress.reload()}
                    />
                  ),
                )}
                {section(
                  'first_contract',
                  'Your first contract',
                  'The terms you work under. Needs a client first.',
                  statusOf('first_client') !== 'done' ? (
                    <p className="text-sm text-muted-foreground">Add a client above first.</p>
                  ) : statusOf('first_contract') === 'done' ? (
                    <p className="text-sm">
                      You have added a contract.{' '}
                      <Link href="/contracts" className="underline underline-offset-4">
                        See your contracts
                      </Link>
                    </p>
                  ) : (
                    <ContractForm
                      corporationPath={corp.path}
                      onCancel={() => undefined}
                      onSaved={() => progress.reload()}
                    />
                  ),
                )}
                {section(
                  'opening_balances',
                  'Opening balances',
                  'Balances as of your start date, or leave them for your accountant.',
                  <OpeningBalancesForm
                    corporationPath={corp.path}
                    canEdit
                    canReadShareholders={corp.can('shareholder.read')}
                    canReadBankAccounts={corp.can('bank_account.read')}
                    today={today}
                    onSaved={progress.reload}
                  />,
                )}
              </>
            ) : null}
            {step === 5 ? <AllSet progress={progress.data} go={go} /> : null}
          </div>
        ) : null}
      </LoadState>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Button variant="outline" disabled={step === 1} onClick={() => go(step - 1)}>
          <ArrowLeft aria-hidden /> Back
        </Button>
        <div className="flex flex-wrap gap-2">
          {step < STEPS.length ? (
            <>
              {current.keys.length > 0 && current.keys.some((k) => statusOf(k) === 'open') ? (
                <Button variant="ghost" disabled={mark.busy} onClick={() => skip(current.keys)}>
                  Skip for now
                </Button>
              ) : null}
              <Button onClick={() => go(step + 1)}>
                Continue <ArrowRight aria-hidden />
              </Button>
            </>
          ) : (
            <Button asChild>
              <Link href="/dashboard">Go to the dashboard</Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function AboutYou() {
  const { me } = useAppContext();
  const action = useAction();
  const [saved, setSaved] = React.useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    setSaved(false);
    if (
      await action.run(() =>
        apiFetch('PATCH', '/me', { fullName: v.fullName, timezone: v.timezone }),
      )
    )
      setSaved(true);
  }
  const tz =
    me.user.timezone && TIMEZONES.includes(me.user.timezone) ? me.user.timezone : 'America/Toronto';
  return (
    <Card>
      <CardHeader>
        <CardTitle>About you</CardTitle>
        <CardDescription>
          Your name and timezone. Your email is {me.user.email ?? 'your sign-in address'}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <TextField
            name="fullName"
            label="Your name *"
            defaultValue={me.user.fullName}
            required
            maxLength={120}
            autoComplete="name"
            error={action.fields.fullName}
          />
          <SelectField
            name="timezone"
            label="Your timezone"
            defaultValue={tz}
            options={TIMEZONES.map((z) => ({
              value: z,
              label: z.replace('America/', '').replace('_', ' '),
            }))}
            error={action.fields.timezone}
          />
          <FormError message={action.error} />
          {saved ? (
            <Alert tone="info" role="status">
              Saved.
            </Alert>
          ) : null}
          <FormActions busy={action.busy} submitLabel="Save" />
        </form>
      </CardContent>
    </Card>
  );
}

function AllSet({ progress, go }: { progress: Progress | undefined; go: (n: number) => void }) {
  const stepFor = (k: OnboardingStepKey) => STEPS.findIndex((s) => s.keys.includes(k)) + 1;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{progress?.complete ? 'You are all set' : 'Where you are'}</CardTitle>
        <CardDescription>
          Anything skipped stays on your dashboard until you finish it or decide you do not need it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y divide-border">
          {(progress?.steps ?? []).map((s) => (
            <li
              key={s.key}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <span>
                <span className="font-medium">{s.title}</span>
                <span className="block text-muted-foreground">{s.description}</span>
              </span>
              <span className="flex items-center gap-2">
                <StatusBadge
                  tone={
                    s.status === 'done' ? 'positive' : s.status === 'skipped' ? 'neutral' : 'info'
                  }
                >
                  {s.status === 'done' ? 'Done' : s.status === 'skipped' ? 'Skipped' : 'To do'}
                </StatusBadge>
                {s.status !== 'done' ? (
                  <Button size="sm" variant="outline" onClick={() => go(stepFor(s.key))}>
                    Open
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
