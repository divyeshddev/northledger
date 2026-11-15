/**
 * Guided onboarding (spec 7.2, 7.3). Every step after the corporation exists is optional and can be skipped and resumed. A step
 * is "done" when the user marked it done OR the data it collects already exists, so progress is never out of step with the
 * records.
 */
export const ONBOARDING_STEPS = [
  {
    key: 'profile',
    title: 'Business profile',
    description: 'Address, industry and website for your corporation.',
    href: '/settings/corporation',
  },
  {
    key: 'shareholders',
    title: 'Shareholders',
    description: 'Who owns the corporation: name, share class and ownership percentage.',
    href: '/settings/shareholders',
  },
  {
    key: 'tax',
    title: 'GST/HST and payroll',
    description: 'Registration, accounting method, filing frequency and payroll account status.',
    href: '/settings/corporation',
  },
  {
    key: 'banks',
    title: 'Bank and card accounts',
    description: 'The accounts the corporation uses. Name, type and last four digits only.',
    href: '/settings/bank-accounts',
  },
  {
    key: 'first_client',
    title: 'First client',
    description: 'Add a client you work for.',
    href: '/clients',
  },
  {
    key: 'first_contract',
    title: 'First contract',
    description: 'Record the terms you work under.',
    href: '/contracts',
  },
  {
    key: 'opening_balances',
    title: 'Opening balances',
    description: 'Balances as of your start date, or leave them for your accountant.',
    href: '/settings/opening-balances',
  },
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]['key'];
export type OnboardingStepState = 'done' | 'skipped';
export type OnboardingStepStatus = 'done' | 'skipped' | 'open';

export interface OnboardingFacts {
  hasProfileDetails: boolean;
  hasShareholders: boolean;
  hasGstRecord: boolean;
  hasBankAccounts: boolean;
  hasClient: boolean;
  hasContract: boolean;
  hasOpeningBalances: boolean;
}

const FACT_FOR: Record<OnboardingStepKey, keyof OnboardingFacts> = {
  profile: 'hasProfileDetails',
  shareholders: 'hasShareholders',
  tax: 'hasGstRecord',
  banks: 'hasBankAccounts',
  first_client: 'hasClient',
  first_contract: 'hasContract',
  opening_balances: 'hasOpeningBalances',
};

export interface OnboardingProgress {
  steps: {
    key: OnboardingStepKey;
    title: string;
    description: string;
    href: string;
    status: OnboardingStepStatus;
  }[];
  doneCount: number;
  total: number;
  /** The first step still open, or null when nothing is open. */
  nextKey: OnboardingStepKey | null;
  complete: boolean;
}

export function onboardingProgress(
  state: Partial<Record<string, string>> | null | undefined,
  facts: OnboardingFacts,
): OnboardingProgress {
  const steps = ONBOARDING_STEPS.map((s) => {
    const marked = state?.[s.key];
    const status: OnboardingStepStatus = facts[FACT_FOR[s.key]]
      ? 'done'
      : marked === 'done'
        ? 'done'
        : marked === 'skipped'
          ? 'skipped'
          : 'open';
    return { ...s, status };
  });
  const open = steps.find((s) => s.status === 'open');
  return {
    steps,
    doneCount: steps.filter((s) => s.status === 'done').length,
    total: steps.length,
    nextKey: open?.key ?? null,
    complete: !open,
  };
}
