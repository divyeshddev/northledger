import type { TenantContext } from './guards';
import { dbCall } from './db';
import { problems } from './problem';
import {
  computeDocument,
  toWireLines,
  type PostingLine,
  dueDate as addDays,
  restrictedItcPercent,
  splitExpense,
  type DocumentLineInput,
} from '@northledger/domain/accounting';
import { pickRate } from '@northledger/domain/tax';
import { Money } from '@northledger/domain/money';
import type { ExpenseInput, InvoiceDraftInput } from '@northledger/validation';

/** GST/HST context at a date: is the corporation registered, and what rate applies to the place of supply. */
export async function taxContext(ctx: TenantContext, province: string | null, date: string) {
  const regs = await dbCall(
    ctx.supabase
      .from('corporation_gst_registrations')
      .select('registered, effective_from, effective_to')
      .eq('corporation_id', ctx.corporationId)
      .eq('registered', true)
      .lte('effective_from', date),
  );
  const registered = (regs ?? []).some((r) => !r.effective_to || r.effective_to >= date);
  let rate: string | null = null;
  if (province) {
    const rows = await dbCall(
      ctx.supabase
        .from('tax_rate_lookup' as never)
        .select('scope, value::text, effective_from, effective_to')
        .eq('rule', 'gst_hst')
        .eq('scope', province)
        .lte('effective_from', date),
    );
    // the ONE effective-dated lookup (packages/domain pickRate), also covered by its own unit tests
    const hit = pickRate(
      (
        (rows ?? []) as unknown as {
          scope: string;
          value: string;
          effective_from: string;
          effective_to: string | null;
        }[]
      ).map((r) => ({
        scope: r.scope,
        value: r.value,
        effectiveFrom: r.effective_from,
        effectiveTo: r.effective_to,
      })),
      province,
      date,
    );
    rate = hit ? String(hit).replace(/\.?0+$/, '') : null;
  }
  return { registered, rate };
}

function wireLines(lines: ReturnType<typeof computeDocument>['lines']) {
  return lines.map((l) => ({
    description: l.description,
    quantity: l.quantity,
    unit_price: l.unitPrice,
    line_total: l.lineTotal,
    tax_code: l.taxCode,
    tax_rate: l.taxRate,
    tax_amount: l.taxAmount,
    ...(l.revenueAccountId ? { revenue_account_id: l.revenueAccountId } : {}),
    ...(l.timeEntryIds && l.timeEntryIds.length > 0 ? { time_entry_ids: l.timeEntryIds } : {}),
  }));
}

/** Server-side arithmetic for a draft invoice (the client never supplies a total). */
export async function buildInvoicePayload(ctx: TenantContext, input: InvoiceDraftInput) {
  const client = await dbCall(
    ctx.supabase
      .from('clients')
      .select('id, province_for_tax, payment_terms_days')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', input.clientId)
      .maybeSingle(),
  );
  if (!client) throw problems.notFound();
  const lines = input.lines as DocumentLineInput[];
  const wantsTax = lines.some((l) => l.taxCode === 'gst_hst');
  const { registered, rate } = await taxContext(ctx, client.province_for_tax, input.issueDate);
  if (wantsTax && !registered)
    throw problems.invalid(
      'The corporation is not registered for GST/HST on that date, so it cannot charge it.',
    );
  if (wantsTax && !client.province_for_tax)
    throw problems.invalid(
      'Choose the client’s province (place of supply) before charging GST/HST.',
    );
  if (wantsTax && rate === null)
    throw problems.invalid(
      'No GST/HST rate is on file for that province and date. Enter the lines as zero-rated or exempt, or ask your accountant.',
    );
  const doc = computeDocument(lines, rate);
  const terms = input.paymentTermsDays ?? client.payment_terms_days;
  return {
    client_id: input.clientId,
    contract_id: input.contractId ?? null,
    issue_date: input.issueDate,
    due_date: input.dueDate ?? addDays(input.issueDate, terms),
    service_period_start: input.servicePeriodStart ?? null,
    service_period_end: input.servicePeriodEnd ?? null,
    payment_terms_days: terms,
    place_of_supply_province: wantsTax
      ? client.province_for_tax
      : (client.province_for_tax ?? null),
    notes: input.notes ?? null,
    subtotal: doc.subtotal,
    tax_total: doc.taxTotal,
    total: doc.total,
    lines: wireLines(doc.lines),
    ...(input.clientRequestId ? { client_request_id: input.clientRequestId } : {}),
    ...(input.expectedRowVersion ? { expected_row_version: input.expectedRowVersion } : {}),
  };
}

export async function buildCreditNotePayload(
  ctx: TenantContext,
  input: {
    invoiceId: string;
    issueDate: string;
    reason: string;
    lines: DocumentLineInput[];
    clientRequestId?: string;
    expectedRowVersion?: number;
  },
) {
  const inv = await dbCall(
    ctx.supabase
      .from('invoices')
      .select('id, issue_date, place_of_supply_province')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', input.invoiceId)
      .maybeSingle(),
  );
  if (!inv) throw problems.notFound();
  const wantsTax = input.lines.some((l) => l.taxCode === 'gst_hst');
  // Rate and registration are looked up at the ORIGINAL invoice date (Review 15): a March invoice is credited at its own rate.
  const { rate } = await taxContext(ctx, inv.place_of_supply_province, inv.issue_date);
  if (wantsTax && rate === null)
    throw problems.invalid('No GST/HST rate is on file for the original invoice.');
  const doc = computeDocument(input.lines, rate);
  return {
    invoice_id: input.invoiceId,
    issue_date: input.issueDate,
    reason: input.reason,
    subtotal: doc.subtotal,
    tax_total: doc.taxTotal,
    total: doc.total,
    lines: wireLines(doc.lines),
    ...(input.clientRequestId ? { client_request_id: input.clientRequestId } : {}),
    ...(input.expectedRowVersion ? { expected_row_version: input.expectedRowVersion } : {}),
  };
}

/** Server-side business-use split and restricted ITC for an expense. */
export async function buildExpensePayload(ctx: TenantContext, input: ExpenseInput) {
  const cat = await dbCall(
    ctx.supabase
      .from('expense_categories')
      .select('id, is_meal, status')
      .eq('corporation_id', ctx.corporationId)
      .eq('id', input.categoryId)
      .maybeSingle(),
  );
  if (!cat || cat.status !== 'active') throw problems.invalid('Choose an active expense category.');
  const { registered } = await taxContext(ctx, null, input.expenseDate);
  const methods = await dbCall(
    ctx.supabase
      .from('corporation_gst_methods')
      .select('method, effective_from, effective_to')
      .eq('corporation_id', ctx.corporationId)
      .eq('method', 'quick')
      .lte('effective_from', input.expenseDate),
  );
  const quick = (methods ?? []).some((m) => !m.effective_to || m.effective_to >= input.expenseDate);
  let rulePct: string | null = null;
  if (cat.is_meal) {
    const rules = await dbCall(
      ctx.supabase
        .from('tax_rate_lookup' as never)
        .select('value::text, effective_to')
        .eq('rule', 'meals_itc_percent')
        .lte('effective_from', input.expenseDate),
    );
    const hit = ((rules ?? []) as unknown as { value: string; effective_to: string | null }[]).find(
      (r) => !r.effective_to || r.effective_to >= input.expenseDate,
    );
    rulePct = hit ? String(hit.value).replace(/\.?0+$/, '') : null;
  }
  const taxAmount = input.taxCode === 'gst_hst' ? input.taxAmount : '0.00';
  const totalStr = Money.parse(input.amountBeforeTax).add(Money.parse(taxAmount)).toString();
  const itcPct = restrictedItcPercent(input.itcEligiblePercentage ?? '100', rulePct);
  const itcAllowed =
    registered && input.taxCode === 'gst_hst' && !(quick && input.classification === 'operating');
  const split = splitExpense({
    totalAmount: totalStr,
    taxAmount,
    businessUsePercent: input.businessUsePercentage,
    itcEligiblePercent: itcPct,
    itcAllowed,
  });
  const reviewRequired =
    cat.is_meal ||
    (Number(split.personalAmount) > 0 &&
      input.paidByType !== 'shareholder' &&
      input.personalShareTreatment === 'corporation_bears_review');
  return {
    supplier_id: input.supplierId ?? null,
    supplier_reference: input.supplierReference ?? null,
    expense_date: input.expenseDate,
    description: input.description,
    category_id: input.categoryId,
    amount_before_tax: input.amountBeforeTax,
    tax_amount: taxAmount,
    total_amount: totalStr,
    tax_code: input.taxCode,
    itc_eligible_percentage: itcPct,
    business_use_percentage: input.businessUsePercentage,
    deductible_percentage: input.deductiblePercentage ?? (cat.is_meal ? '50' : '100'),
    classification: input.classification,
    personal_share_treatment: input.personalShareTreatment,
    expense_amount: split.expenseAmount,
    itc_amount: split.itcAmount,
    personal_amount: split.personalAmount,
    paid_by_type: input.paidByType,
    paid_by_bank_account_id: input.paidByType === 'bank_account' ? input.paidByBankAccountId : null,
    paid_by_shareholder_id: input.paidByType === 'shareholder' ? input.paidByShareholderId : null,
    charged_shareholder_id: input.chargedShareholderId ?? null,
    review_status: reviewRequired ? 'review_required' : 'none',
    notes: input.notes ?? null,
    client_id: input.clientId ?? null,
    contract_id: input.contractId ?? null,
    vehicle_id: input.vehicleId ?? null,
    ...(input.clientRequestId ? { client_request_id: input.clientRequestId } : {}),
    ...(input.expectedRowVersion ? { expected_row_version: input.expectedRowVersion } : {}),
  };
}

/** Runs a pure posting-rule builder; its refusals (a RangeError) are the user's problem, not a server error. */
export function postingLines(build: () => PostingLine[]) {
  try {
    return toWireLines(build());
  } catch (e) {
    if (e instanceof RangeError) throw problems.invalid(e.message);
    throw e;
  }
}
