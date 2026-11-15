import { buildEstimate } from '../tax/estimate';

/**
 * Advisories driven by simple facts. They are worded as "discuss with your accountant" and are never a determination
 * (spec 13.6, CLAUDE.md §7).
 */
export interface AdvisoryFacts {
  clientsInvoiced12m: number;
  invoices12m: number;
  nonShareholderEmployees: number;
}

export interface Advisory {
  id: 'personal_services_business' | 'shareholder_loan';
  title: string;
  body: string;
  facts: string[];
}

export function personalServicesAdvisory(f: AdvisoryFacts): Advisory | null {
  if (f.invoices12m === 0 || f.clientsInvoiced12m !== 1 || f.nonShareholderEmployees > 0)
    return null;
  return {
    id: 'personal_services_business',
    title: 'Worth discussing with your accountant: personal services business rules',
    body: 'Your corporation has invoiced essentially one client over the last 12 months and has no employees other than its owners. In situations like this the personal services business rules may be relevant, and they can change how income and expenses are taxed. This is a general note based on two facts, not a finding that the rules apply to you. Please discuss it with your accountant.',
    facts: [
      `Clients invoiced in the last 12 months: ${f.clientsInvoiced12m}`,
      `Employees other than shareholders: ${f.nonShareholderEmployees}`,
    ],
  };
}

export function shareholderLoanAdvisory(
  balancesOwedByShareholder: readonly { name: string; balance: string }[],
): Advisory | null {
  if (balancesOwedByShareholder.length === 0) return null;
  return {
    id: 'shareholder_loan',
    title: 'Worth discussing with your accountant: a shareholder owes the corporation',
    body: 'At least one shareholder owes the corporation money. Amounts owed by a shareholder can have tax consequences if they are not repaid in time. NorthLedger does not calculate any consequence: please review the balance with your accountant before the year end.',
    facts: balancesOwedByShareholder.map((b) => `${b.name}: ${b.balance}`),
  };
}

export { buildEstimate };
