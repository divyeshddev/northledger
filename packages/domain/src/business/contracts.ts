import { addDays, addMonths, type IsoDate } from '../dates';

/**
 * Contract rules (spec 9.2, 9.3; SCHEMA §5). One implementation: the forms, the API schemas and the mobile app all call these
 * functions, and the database mirrors them as CHECK constraints (pinned by pgTAP 090-business).
 *
 * `contractType` is the commercial arrangement; `billingModel` is how it is billed. The model decides which rate column is
 * required, which time unit applies and whether time on it can be billable.
 */
export const CONTRACT_TYPES = [
  'hourly',
  'daily',
  'fixed',
  'retainer',
  'milestone',
  'custom',
] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const BILLING_MODELS = [
  'time_hours',
  'time_days',
  'fixed',
  'recurring',
  'milestone',
  'manual',
] as const;
export type BillingModel = (typeof BILLING_MODELS)[number];

export const CONTRACT_STATUSES = [
  'draft',
  'active',
  'on_hold',
  'completed',
  'cancelled',
  'archived',
] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const BILLING_FREQUENCIES = [
  'weekly',
  'biweekly',
  'monthly',
  'quarterly',
  'on_completion',
  'custom',
] as const;
export type BillingFrequency = (typeof BILLING_FREQUENCIES)[number];

export const RECURRING_CADENCES = ['weekly', 'biweekly', 'monthly', 'quarterly', 'custom'] as const;
export type RecurringCadence = (typeof RECURRING_CADENCES)[number];

export type RateField = 'hourly_rate' | 'daily_rate' | 'fixed_amount' | 'monthly_retainer';

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  hourly: 'Hourly',
  daily: 'Daily',
  fixed: 'Fixed price',
  retainer: 'Retainer',
  milestone: 'Milestone',
  custom: 'Custom',
};
export const BILLING_MODEL_LABEL: Record<BillingModel, string> = {
  time_hours: 'Billed from hours worked',
  time_days: 'Billed from days worked',
  fixed: 'One fixed amount',
  recurring: 'Recurring monthly retainer',
  milestone: 'Billed by milestone',
  manual: 'Billed manually',
};
export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
  archived: 'Archived',
};

/** Billing models a contract type may use (a custom contract may use any). */
export function allowedBillingModels(type: ContractType): readonly BillingModel[] {
  switch (type) {
    case 'hourly':
      return ['time_hours'];
    case 'daily':
      return ['time_days'];
    case 'fixed':
      return ['fixed'];
    case 'retainer':
      return ['recurring'];
    case 'milestone':
      return ['milestone'];
    case 'custom':
      return BILLING_MODELS;
  }
}

export function defaultBillingModel(type: ContractType): BillingModel {
  return allowedBillingModels(type)[0]!;
}

/** The rate column a model requires; `null` when it has none. Milestone totals use fixed_amount optionally. */
export function requiredRateField(model: BillingModel): RateField | null {
  switch (model) {
    case 'time_hours':
      return 'hourly_rate';
    case 'time_days':
      return 'daily_rate';
    case 'fixed':
      return 'fixed_amount';
    case 'recurring':
      return 'monthly_retainer';
    default:
      return null;
  }
}

/** Rate columns a model may store (anything else must be empty). */
export function allowedRateFields(model: BillingModel): readonly RateField[] {
  const required = requiredRateField(model);
  if (required) return [required];
  return model === 'milestone' ? ['fixed_amount'] : [];
}

/** The time unit a model forces; `null` means either unit is accepted (and such time is never billable). */
export function timeUnitFor(model: BillingModel): 'hours' | 'days' | null {
  return model === 'time_hours' ? 'hours' : model === 'time_days' ? 'days' : null;
}

/** Only hourly and daily contracts bill from time entries. */
export function billsFromTime(model: BillingModel): boolean {
  return model === 'time_hours' || model === 'time_days';
}

export interface ContractTermsInput {
  contractType: ContractType;
  billingModel: BillingModel;
  hourlyRate?: string | null;
  dailyRate?: string | null;
  fixedAmount?: string | null;
  monthlyRetainer?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  recurringCadence?: RecurringCadence | null;
  recurringIntervalDays?: number | null;
  recurringNextDate?: string | null;
  renewalReminderDays?: number | null;
}

export interface TermsIssue {
  field: string;
  message: string;
}

/** The business rules the database also enforces; returns plain-language issues (empty = valid). */
export function validateContractTerms(t: ContractTermsInput): TermsIssue[] {
  const issues: TermsIssue[] = [];
  if (!allowedBillingModels(t.contractType).includes(t.billingModel)) {
    issues.push({
      field: 'billingModel',
      message: `A ${CONTRACT_TYPE_LABEL[t.contractType].toLowerCase()} contract cannot use “${BILLING_MODEL_LABEL[t.billingModel]}”.`,
    });
  }
  const required = requiredRateField(t.billingModel);
  const provided: Record<RateField, string | null | undefined> = {
    hourly_rate: t.hourlyRate,
    daily_rate: t.dailyRate,
    fixed_amount: t.fixedAmount,
    monthly_retainer: t.monthlyRetainer,
  };
  const fieldName: Record<RateField, string> = {
    hourly_rate: 'hourlyRate',
    daily_rate: 'dailyRate',
    fixed_amount: 'fixedAmount',
    monthly_retainer: 'monthlyRetainer',
  };
  if (required && !provided[required]) {
    issues.push({
      field: fieldName[required],
      message: 'Enter the amount for this billing model.',
    });
  }
  const allowed = allowedRateFields(t.billingModel);
  for (const f of Object.keys(provided) as RateField[]) {
    if (provided[f] && !allowed.includes(f)) {
      issues.push({ field: fieldName[f], message: 'This billing model does not use this amount.' });
    }
  }
  if (t.startDate && t.endDate && t.endDate < t.startDate) {
    issues.push({ field: 'endDate', message: 'The end date cannot be before the start date.' });
  }
  if (t.recurringCadence === 'custom' && !t.recurringIntervalDays) {
    issues.push({
      field: 'recurringIntervalDays',
      message: 'Enter the number of days between invoices.',
    });
  }
  if (t.recurringIntervalDays && t.recurringCadence !== 'custom') {
    issues.push({
      field: 'recurringIntervalDays',
      message: 'Only a custom schedule has an interval in days.',
    });
  }
  if (t.recurringNextDate && !t.recurringCadence) {
    issues.push({ field: 'recurringNextDate', message: 'Choose a recurring schedule first.' });
  }
  if (t.renewalReminderDays != null && !t.endDate) {
    issues.push({ field: 'renewalReminderDays', message: 'A renewal reminder needs an end date.' });
  }
  return issues;
}

/** The date after `from` on which the next recurring draft is due. */
export function nextRecurringDate(
  from: IsoDate,
  cadence: RecurringCadence,
  intervalDays?: number | null,
): IsoDate {
  switch (cadence) {
    case 'weekly':
      return addDays(from, 7);
    case 'biweekly':
      return addDays(from, 14);
    case 'monthly':
      return addMonths(from, 1);
    case 'quarterly':
      return addMonths(from, 3);
    case 'custom':
      if (!intervalDays || intervalDays < 1)
        throw new Error('A custom schedule needs an interval in days.');
      return addDays(from, intervalDays);
  }
}

/** When the renewal reminder falls: `days` before the end date (the reminder UI of Phase 8 reads this). */
export function renewalReminderDate(endDate: IsoDate | null, days: number | null): IsoDate | null {
  if (!endDate || days == null) return null;
  return addDays(endDate, -days);
}

const TRANSITIONS: Record<ContractStatus, readonly ContractStatus[]> = {
  draft: ['active', 'cancelled', 'archived'],
  active: ['on_hold', 'completed', 'cancelled', 'archived'],
  on_hold: ['active', 'completed', 'cancelled', 'archived'],
  completed: ['active', 'archived'],
  cancelled: ['draft', 'archived'],
  archived: ['draft', 'active', 'on_hold', 'completed', 'cancelled'],
};

export function canTransitionContract(from: ContractStatus, to: ContractStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Archiving or restoring needs `record.archive`; every other move needs only `contract.write`. */
export function isArchiveMove(from: ContractStatus, to: ContractStatus): boolean {
  return (from === 'archived') !== (to === 'archived');
}
