# NORTHLEDGER — PRODUCT SPECIFICATION (v2)

**Product:** NorthLedger
**Category:** Financial Management / Business Operations SaaS
**Initial Market:** Canada
**Initial Jurisdiction:** Ontario
**Primary Currency:** CAD
**Platforms:** Web application first, then native iOS and Android apps
**Business model:** Subscription SaaS

This document says **what** NorthLedger must do. How Claude Code must work is in `CLAUDE.md`. What to do in each session is in `prompts/`.

## How to read this document

- Part numbers match the original master prompt so nothing is lost in translation.
- Parts 1, 2, 30 and 31 of the original (model roles, the architecture review process, development rules, execution process) now live in `CLAUDE.md` and `prompts/00-kickoff-architecture.md`. They are not repeated here.
- Sections headed **"Added in v2"** are new requirements from the review. They carry the same weight as the original text. Where an addition conflicts with older text in the same part, the addition wins.
- Parts 24 and 25 were rewritten. Parts 33 to 38 are new.

## Contents

| Part | Topic |
|---|---|
| 3 | Product vision |
| 4 | Product priorities |
| 5 | Technical stack |
| 6 | Multi-tenant architecture and roles |
| 7 | Authentication and onboarding |
| 8 | Dashboard |
| 9 | Clients, contracts and time tracking |
| 10 | Invoicing and income |
| 11 | Expense management |
| 12 | Vehicle and mileage |
| 13 | Payroll and owner compensation |
| 14 | GST/HST management |
| 15 | Financial reporting and accounting foundation |
| 16 | Document management |
| 17 | Tasks and reminders |
| 18 | Database design |
| 19 | Premium UI and design system |
| 20 | Public marketing website |
| 21 | SaaS monetization |
| 22 | Security and privacy |
| 23 | Canadian CRA and tax references |
| 24 | Folder structure (monorepo) |
| 25 | Implementation roadmap |
| 26 | Testing and QA |
| 27 | Acceptance criteria |
| 28 | Deployment |
| 29 | Project documentation |
| 32 | Final product quality standard |
| 33 | Shareholder loan and equity |
| 34 | Bank and credit card accounts |
| 35 | Period locking and year-end close |
| 36 | Platform operations |
| 37 | Mobile apps: iOS and Android |
| 38 | Validation and go-to-market |

---

# PART 3 — PRODUCT VISION

## 3.1 Product name

**NorthLedger**

Working tagline:

**Your corporation. Your finances. One intelligent workspace.**

Alternative brand messaging:

**Run your business. Understand your numbers. Stay in control.**

Keep the brand name, colours, typography, assets, and identity configuration centralized.

Do not assume domain or trademark availability.

## 3.2 What are we building?

NorthLedger is a premium financial management and business operations platform for independent professionals operating through incorporated businesses.

The platform should serve as a central operating system for their corporation.

A contractor should be able to:

- Manage multiple clients.
- Manage multiple contracts.
- Track contract income.
- Create and track invoices.
- Record payments.
- Record every relevant business expense.
- Upload and organize receipts.
- Track vehicle expenses.
- Track business mileage.
- Record shareholder salary.
- Track payroll deductions.
- Record dividends separately.
- Track GST/HST.
- View financial performance.
- Generate year-end accountant reports.
- Manage business documents.
- Manage upcoming deadlines.
- Invite bookkeepers and team members.

The experience should feel like a combination of:

- A professional financial command centre.
- A modern business operating system.
- A personal CFO for independent professionals.
- A secure digital corporate workspace.

The platform should simplify financial management without pretending to replace accountants, tax professionals, or specialized payroll services.

## 3.3 Target audience

Initially serve Canadian independent contractors.

### Technology contractors
- Software developers.
- IT consultants.
- Business analysts.
- Project managers.
- Cybersecurity professionals.
- Systems administrators.
- Technical consultants.

### Engineering and construction
- Civil engineers.
- General contractors.
- Electricians.
- Plumbers.
- Skilled trades.
- Construction consultants.

### Professional services
- Marketing consultants.
- Business consultants.
- Designers.
- Independent advisors.
- Other incorporated professionals.

Do not hardcode the platform around a single profession.

---

# PART 4 — PRODUCT PRIORITIES

Build incrementally.

The three stages below describe product scope (what is in the MVP, what comes with paid plans, what comes later). They are not the build phases. The build phases 0 to 10 are in Part 25.

## Stage 1: Core commercial MVP

- Authentication.
- Onboarding.
- Workspaces.
- Corporation management.
- Multi-tenant security.
- Roles and permissions.
- Client management.
- Contract management.
- Invoice management.
- Income tracking.
- Expense management.
- Receipt attachments.
- Mileage tracking.
- Salary recordkeeping.
- Dividend tracking.
- GST/HST tracking.
- Financial dashboard.
- Profit and Loss.
- Expense reports.
- Year-end exports.
- Document management.
- Task management.
- Responsive UI.
- Dark mode.
- Audit logging.

## Stage 2: Paid SaaS capabilities

- Stripe billing.
- Monthly and annual plans.
- Free trials.
- Subscription management.
- Feature entitlements.
- OCR receipt processing.
- Bank statement imports.
- Transaction matching.
- Advanced reporting.
- Accountant collaboration.
- Email notifications.
- Recurring invoices.
- Additional corporation plans.
- Increased storage plans.

## Stage 3: Premium expansion

- Automated bank connections.
- AI-assisted expense categorization.
- AI-assisted receipt extraction.
- Cash-flow forecasting.
- Financial insights.
- Advanced vehicle tracking.
- Accountant portal.
- Accounting integrations.
- Mobile application.
- Advanced payroll integrations.
- Additional jurisdictions.
- International currency support.

Prioritize reliable financial workflows over building too many features simultaneously.

## Added in v2 — Changes to MVP scope

Add to Stage 1 (core commercial MVP):

- Double-entry ledger, chart of accounts, balance sheet, trial balance and general ledger export (Part 15).
- Shareholders and the shareholder loan account (Part 33).
- Bank and credit card accounts as records (Part 34).
- Time tracking that feeds invoices (Part 9.3).
- Suppliers as a managed list and a capital asset register (Part 11).
- Credit notes (Part 10).
- GST/HST Quick Method and place of supply (Part 14).
- Period locking and a year-end checklist (Part 35).
- An Accountant role with a free seat (Part 6).
- CSV import for clients, expenses and invoices (Part 36).

If the schedule is under pressure, these may slip out of the MVP without architectural cost: the task calendar view, document version history, the About page, unusual-expense insights, recurring invoice drafts. The items in the list above may not slip, because adding them later means reworking the data model.

Native iOS and Android apps are a planned phase, not a distant possibility. See Part 37. Every architectural decision must keep them cheap to build.

---

# PART 5 — TECHNICAL STACK

Choose the best current, stable, production-compatible stack.

Preferred technologies:

| Component | Technology |
|---|---|
| Framework | Next.js App Router |
| Language | TypeScript strict |
| UI | React |
| Styling | Tailwind CSS |
| Design components | shadcn/ui + Radix UI |
| Database | PostgreSQL |
| Backend platform | Supabase |
| Authentication | Supabase Auth |
| Authorization | PostgreSQL RLS + application RBAC |
| Storage | Supabase Storage |
| Forms | React Hook Form |
| Validation | Zod |
| Tables | TanStack Table |
| Charts | Recharts |
| Icons | Lucide |
| Decimal arithmetic | Decimal.js or equivalent |
| PDF | Appropriate server-side PDF solution |
| Email | Resend or equivalent |
| Unit testing | Vitest |
| E2E testing | Playwright |
| Database testing | pgTAP / Supabase CLI |
| Hosting | Vercel |
| Error monitoring | Sentry or equivalent |
| PWA | Appropriate maintained Next.js-compatible solution |
| Future mobile | React Native / Expo |

Verify current official documentation and package compatibility.

Do not use deprecated dependencies.

Avoid unnecessary abstractions and overengineering.

## 5.1 Architectural principles

Separate:

- UI.
- Components.
- Application features.
- Domain logic.
- Database access.
- Authorization.
- Financial calculations.
- Tax configuration.
- Reporting.
- External integrations.

Financial calculations must never be embedded as arbitrary formulas inside page components.

Use domain services with unit tests.

## 5.2 Financial precision

Never use JavaScript floating-point numbers as the authoritative source for financial calculations.

Use:

- PostgreSQL NUMERIC.
- Decimal arithmetic.
- Explicit rounding policies.
- Defined currency precision.
- Transaction-date-aware tax rules.

Keep financial calculations reproducible.

Store dates appropriately:

- `DATE` for invoice dates, tax dates, pay periods, and other date-only concepts.
- `TIMESTAMPTZ` for actual timestamps and events.

Use explicit timezone handling.

## 5.3 Added in v2 — Stack additions and constraints

| Concern | Requirement |
|---|---|
| Repository | Monorepo with a workspace-aware package manager and task runner. `apps/web`, later `apps/mobile`, shared `packages/`. |
| Shared logic | `packages/domain` (pure TypeScript business and financial logic) and `packages/validation` (Zod schemas). No React, Next.js or Supabase imports in either. |
| API | A versioned API (`/api/v1` route handlers and/or Postgres RPC) that exposes every capability. Server actions may wrap it. They may not replace it. |
| API client | `packages/api-client`: a typed client generated from the API description, used by web and mobile. |
| Background jobs | A scheduler for recurring invoice drafts, reminders and period generation. Choose between database-scheduled jobs and platform cron in Phase 0. Jobs are idempotent and logged. |
| CI | Automated type check, lint, unit tests, database tests and build on every push. |
| Data region | Production database and file storage in a Canadian region. Document where every vendor stores data. |
| Rate limiting | On authentication, invitations, exports and write endpoints. |
| Product analytics | Privacy-respecting, no financial figures or personal data in event payloads. |
| Accessibility testing | Automated checks in CI plus manual keyboard and screen-reader passes. |

---

# PART 6 — MULTI-TENANT ARCHITECTURE

This is a critical architectural requirement.

NorthLedger must be a genuine multi-tenant SaaS from the beginning.

## 6.1 Tenant hierarchy

Use the conceptual structure:

```text
NorthLedger Platform
|
|-- User A
|     |
|     |-- Workspace A
|             |
|             |-- Corporation 1
|             |-- Corporation 2
|             |
|             |-- Team Members
|
|-- User B
      |
      |-- Workspace B
              |
              |-- Corporation 3
              |-- Team Members
```

Requirements:

- One user may belong to multiple workspaces.
- One workspace may have multiple corporations.
- Every corporation must have isolated financial records.
- Team membership must be explicit.
- Corporation-level permissions must be enforced.
- Users must be able to switch between authorized workspaces.
- A user must never gain access to another workspace by guessing IDs.

## 6.2 Roles

Support:

### Owner
Full access, including:
- Corporation settings.
- Financial records.
- User management.
- Workspace ownership.
- Subscription management.
- Exports.
- Security settings.

### Admin
Can:
- Manage business records.
- Manage clients.
- Manage contracts.
- Manage invoices.
- Manage expenses.
- Manage documents.
- View reports.
- Manage permitted application settings.

Cannot:
- Transfer ownership.
- Delete workspace.
- Access owner-only billing and security functions.

### Bookkeeper
Can:
- View financial records.
- Enter income.
- Record expenses.
- Upload receipts.
- Reconcile transactions when available.
- Generate accountant reports.

Cannot:
- Change ownership.
- Manage subscriptions.
- Change owner-level security settings.

### Viewer
Read-only access to explicitly permitted information.

Create a permission matrix.

Enforce permissions in server-side code and PostgreSQL policies.

Never rely on hiding buttons to protect records.

## 6.3 Tenant isolation

Implement:

- RLS on every exposed tenant-owned table.
- Secure workspace membership verification.
- Server-side tenant resolution.
- Corporation-scoped data access.
- Composite foreign keys where appropriate.
- Tenant-scoped storage policies.
- Secure file access.
- Proper RLS indexes.
- Transaction-safe operations.

Do not trust tenant IDs supplied by the browser.

Do not use editable user metadata as the source of authorization.

Do not expose Supabase service-role credentials to the client.

Write actual cross-tenant security tests.

## 6.4 Added in v2 — Accountant role

Add a fifth role.

### Accountant

An external professional invited by the owner. The seat is free and does not count against plan limits. One accountant will often serve many NorthLedger workspaces, so the workspace switcher must handle that well.

Can:
- View all financial records and documents.
- Post adjusting journal entries.
- Mark items as reviewed and clear "accountant review required" flags.
- Lock and unlock fiscal periods.
- Generate all reports and the year-end package.

Cannot:
- Manage team members, subscriptions or ownership.
- Change corporation legal settings.
- Delete records.

## 6.5 Added in v2 — Platform staff are not tenant members

NorthLedger staff have no standing access to tenant data. Support access to a workspace requires a time-limited grant, is fully audited, and is visible to the workspace owner. Platform administration is a separate permission system from tenant roles. See Part 36.

## 6.6 Added in v2 — Corporation-level access

A workspace member's role may be limited to specific corporations within the workspace. A bookkeeper for Corporation 1 must not see Corporation 2 unless explicitly granted.

---

# PART 7 — AUTHENTICATION AND ONBOARDING

## 7.1 Authentication

Support:

- Email/password or magic links.
- Google OAuth.
- Email verification.
- Password reset.
- Secure logout.
- MFA where appropriate.
- Session management.
- Secure invitation acceptance.

Use the supported Supabase SSR implementation for the current Next.js version.

## 7.2 Onboarding

Create a premium guided onboarding flow.

### Step 1 — Personal information
- Name.
- Email.
- Country.
- Province.
- Timezone.

### Step 2 — Business profile
- Legal corporation name.
- Operating name.
- Business number.
- Incorporation date.
- Province of incorporation.
- Address.
- Industry.
- Website.

### Step 3 — Financial settings
- Fiscal year.
- Reporting preference.
- Currency.
- GST/HST registration.
- GST/HST number.
- Filing frequency.
- Payroll account status.

### Step 4 — Initial setup
- First client.
- First contract.
- Opening financial balances, if applicable.
- Expense categories.

### Step 5 — Dashboard

Provide:
- Progress indicator.
- Ability to skip optional steps.
- Ability to return later.
- Helpful explanations.

Do not overwhelm users.

## 7.3 Added in v2 — Onboarding additions

Add to Step 2 (Business profile):
- Shareholders: name, share class, ownership percentage.

Add to Step 3 (Financial settings):
- GST/HST accounting method: regular or Quick Method.
- Bank and credit card accounts used by the corporation (name, type, last four digits only; never full account numbers).
- Functional currency (CAD) and whether the corporation invoices in other currencies.

Add to Step 4 (Initial setup):
- Opening balances as of a chosen start date, including bank balances, receivables, GST/HST owing and the shareholder loan balance. Offer "I'll ask my accountant" and allow this to be completed later by the Accountant role.
- Optional CSV import of clients, expenses and invoices from an existing tool or spreadsheet.

Authentication must be designed so Sign in with Apple can be added when the iOS app ships.

---

# PART 8 — DASHBOARD

Build a sophisticated financial command centre.

The dashboard must use real corporation-specific data.

## 8.1 Main metrics

Display:

- Total income.
- Cash received.
- Total expenses.
- Net profit.
- Outstanding invoices.
- Salary paid.
- Dividends paid.
- GST/HST collected.
- Potential ITCs.
- Estimated GST/HST position.
- Upcoming deadlines.

## 8.2 Period selector

Support:

- Current month.
- Previous month.
- Current quarter.
- Previous quarter.
- Current fiscal year.
- Previous fiscal year.
- Custom date range.

## 8.3 Charts

Include:

- Income vs expenses.
- Monthly cash flow.
- Expense categories.
- Revenue by client.
- Contract revenue.
- Invoice aging.
- Owner compensation.

Charts must use actual data.

Do not show fabricated financial values in the real application.

## 8.4 Insights

Display actionable observations:

- Overdue invoices.
- Contracts nearing expiry.
- Expenses missing receipts.
- Upcoming GST/HST filing.
- Unusual expense changes.
- Outstanding bookkeeping tasks.

Start with deterministic rules.

AI insights can be added later.

## 8.5 Added in v2 — Dashboard additions

Add to the main metrics:
- Shareholder loan balance, with a clear indicator of direction (corporation owes shareholder, or shareholder owes corporation).
- Bank and credit card balances per the books.
- Unbilled time and its value.

Add to insights:
- Shareholder loan in a debit position (shareholder owes the corporation), labelled "discuss with your accountant".
- Unbilled time older than a configurable number of days.
- GST/HST periods ended but not marked filed.
- Fiscal periods ready to lock.

Every dashboard figure must come from the same reporting module as the reports (Part 15). A dashboard number that differs from the report for the same period is a defect.

---

# PART 9 — CLIENT AND CONTRACT MANAGEMENT

## 9.1 Clients

Fields:

- Corporation.
- Client name.
- Company name.
- Main contact.
- Email.
- Phone.
- Website.
- Billing address.
- Tax identifier, optional.
- Payment terms.
- Currency.
- Notes.
- Status.

Support:

- Create.
- Edit.
- Archive.
- Search.
- Filter.
- Multiple contacts.
- Related contracts.
- Related invoices.
- Revenue by client.
- Outstanding balances.
- Document attachments.
- Activity history.

Client details must have a polished tab-based layout.

Tabs:

- Overview.
- Contacts.
- Contracts.
- Invoices.
- Documents.
- Activity.

## 9.2 Contracts

Support multiple contracts per client.

Fields:

- Contract number.
- Contract title.
- Client.
- Description.
- Contract type.
- Billing type.
- Hourly rate.
- Daily rate.
- Fixed amount.
- Monthly retainer.
- Start date.
- End date.
- Expected hours.
- Currency.
- Billing frequency.
- Payment terms.
- Renewal reminder.
- Status.
- Documents.

Contract types:

- Hourly.
- Daily.
- Fixed.
- Retainer.
- Milestone.
- Custom.

Support recurring contracts:

- Weekly.
- Biweekly.
- Monthly.
- Quarterly.
- Custom.

Allow recurring invoices to be generated as drafts.

Prevent duplicate draft generation.

Do not send invoices automatically without explicit configuration.

## 9.3 Added in v2 — Time tracking

Contractors on hourly and daily contracts bill from time. Without this, invoices are typed by hand from a spreadsheet.

Time entry fields:
- Corporation.
- Contract (and through it, the client).
- Date.
- Quantity and unit (hours or days), matching the contract billing type.
- Description.
- Billable flag.
- Status: unbilled, invoiced, non-billable.
- Invoice line reference once invoiced.
- Created by.

Requirements:
- A weekly grid that is fast to fill in on desktop and mobile.
- "Add unbilled time" on an invoice draft pulls entries for that contract and period into line items, summarized or itemized.
- An entry can be attached to at most one invoice line. Enforce this in the database.
- Entries on an issued invoice are locked. Voiding the invoice or issuing a credit note releases or adjusts them explicitly.
- Reports: time by client, contract and period; billed versus unbilled.
- Optional client timesheet PDF to attach to an invoice.

---

# PART 10 — INVOICING AND INCOME

Separate invoice records from actual payments and income reporting.

Avoid counting invoice revenue twice.

## 10.1 Invoice management

Invoice statuses:

- Draft.
- Sent.
- Partially paid.
- Paid.
- Overdue.
- Void.

Fields:

- Corporation.
- Client.
- Contract.
- Invoice number.
- Issue date.
- Due date.
- Service period.
- Line items.
- Quantity.
- Rate.
- Subtotal.
- GST/HST.
- Total.
- Amount paid.
- Balance outstanding.
- Currency.
- Payment terms.
- Notes.

Features:

- Create and edit drafts.
- Preview invoices.
- Generate PDFs.
- Mark sent.
- Record sent dates.
- Record partial payments.
- Record full payments.
- Download.
- Email using a configured provider.
- Search and filter.
- Duplicate.
- Void with an audit trail.
- Recurring invoice drafts.

Invoice numbering must be unique within its configured corporation scope.

Issued invoices must not be silently overwritten.

## 10.2 Income records

Support:

- Invoice-related revenue.
- Payments received.
- External invoices.
- Imported revenue records.
- Other business income.
- Adjustments.

Clearly separate:

- Revenue recognized.
- Invoiced amounts.
- Cash received.
- Outstanding receivables.

Support cash and accrual reporting where the source records are sufficient and the chosen accounting policy allows it.

## 10.3 Added in v2 — Credit notes, numbering, currency and receipts of payment

**Credit notes**
- An issued invoice is corrected by a credit note, not by editing it.
- Credit notes have their own number sequence, reference the original invoice, carry tax, and post reversing ledger entries.
- A credit note can reduce the balance of the original invoice or be refunded.

**Invoice numbering**
- Numbers are allocated at the moment of issue, not when a draft is created, so drafts never consume or collide on numbers.
- Allocation is safe when two invoices are issued at the same time.
- The format (prefix, padding, optional year) is configurable per corporation.
- Gaps are avoided. Where a gap occurs it is explained in the audit log.

**Payments**
- Every payment names the bank account it was received into (Part 34).
- Overpayments and unapplied receipts are recorded as such, not forced onto an invoice.
- Writing off an unpaid invoice is a deliberate action flagged for accountant review.

**Currency policy**
- The corporation's functional currency is CAD and the ledger is kept in CAD.
- An invoice or expense may be denominated in another currency. The exchange rate used and the CAD equivalent are stored on the document at its date. The user confirms the rate. A suggested rate may be offered with its source and date.
- When a foreign-currency invoice is paid at a different rate, the difference posts to a realized foreign exchange gain or loss account.
- Unrealized revaluation of open foreign balances at year-end is out of scope for the MVP and listed for the accountant in the year-end package.
- Fable must review this policy in Phase 0.

---

# PART 11 — EXPENSE MANAGEMENT

Expense management is a major commercial selling point.

Build an excellent experience that makes recording, categorizing, and reviewing expenses fast.

## 11.1 Default categories

### Office and operating
- Office rent.
- Coworking.
- Office supplies.
- Cleaning supplies.
- Utilities.
- Telephone.
- Internet.
- Repairs.
- Maintenance.
- Small equipment.
- Postage.

### Professional services
- Accounting.
- Bookkeeping.
- Legal.
- Consulting.
- Professional memberships.
- Licences.
- Insurance.

### Technology
- Software subscriptions.
- Accounting software.
- Development tools.
- Project management tools.
- Cloud hosting.
- Website hosting.
- Domains.
- Website development.
- Computer equipment.
- Cybersecurity.

### Marketing
- Advertising.
- Digital marketing.
- Social media.
- Printing.
- Branding.
- Graphic design.
- Promotional materials.

### Vehicle
- Fuel.
- Insurance.
- Maintenance.
- Repairs.
- Parking.
- Tolls.
- Lease payments.
- Eligible interest.
- Other operating expenses.

### Travel
- Flights.
- Accommodation.
- Transportation.
- Conferences.
- Business travel.
- Other travel expenses.

### Meals and entertainment
- Business meals.
- Client meetings.
- Entertainment.
- Business events.

### Other
- Bank charges.
- Merchant processing fees.
- Loan interest.
- Salaries.
- Employer contributions.
- Employee benefits.
- Inventory.
- Cost of goods sold.
- Business fees.

Create customizable categories.

Do not classify an expense as automatically CRA-approved just because its category exists.

## 11.2 Expense fields

- Corporation.
- Supplier.
- Expense date.
- Reference number.
- Description.
- Category.
- Subcategory.
- Amount before tax.
- GST/HST.
- Total.
- Currency.
- Exchange rate.
- Tax code.
- Potential ITC percentage.
- Business-use percentage.
- Deductible percentage.
- Current/capital classification.
- Payment method.
- Payment date.
- Client.
- Contract.
- Vehicle.
- Receipt.
- Notes.
- Status.
- Created by.
- Updated by.

## 11.3 Expense workflow

Users must be able to:

1. Create an expense.
2. Select supplier.
3. Select category.
4. Enter amount.
5. Enter tax information.
6. Select business-use percentage.
7. Attach receipts.
8. Add notes.
9. Save.
10. View expense history.

Support:

- Quick entry.
- Editing.
- Archive workflows.
- Search.
- Filtering.
- Bulk categorization where safe.
- Multiple attachments.

## 11.4 Receipts

MVP:

- PDF.
- JPG.
- JPEG.
- PNG.
- Private file storage.
- Preview.
- Download.
- Multiple receipts.
- Upload date.
- Uploader.
- Related expense.

Later:

- OCR.
- Supplier extraction.
- Date extraction.
- Tax extraction.
- Total extraction.
- Suggested categories.
- Duplicate detection.

OCR suggestions must be reviewed before being saved as authoritative financial records.

## 11.5 Tax treatment

Support:

- Business-use percentage.
- Deductible percentage.
- ITC eligibility.
- Capital classification.
- Review status.
- Tax notes.

Important examples:

- Meals and entertainment may be subject to limitations.
- Personal expenses are not automatically deductible.
- Capital property is different from ordinary operating expenditure.
- GST/HST input tax credits and income-tax deductions are separate concepts.
- Recoverable ITCs should not be double counted as expenses.
- Prepaid expenses may require allocation.

Provide labels such as:

- Suggested category.
- Potentially deductible.
- Accountant review required.
- Capital expense.
- Personal allocation required.

These are workflow classifications, not definitive CRA rulings.

## 11.6 Added in v2 — Suppliers, who paid, restricted credits and capital assets

**Suppliers**
- Suppliers are a managed list (name, default category, default tax code, GST/HST number where known), not free text. Free-text entry creates or matches a supplier.

**Paid by**
- Every expense records how it was paid: a corporate bank account, a corporate credit card, or personally by a shareholder or employee.
- An expense paid personally by a shareholder credits the shareholder loan account (Part 33). An expense paid personally by an employee creates a reimbursement payable.
- A personal purchase made with corporate funds is recorded against the shareholder loan, not as a business expense.

**Restricted input tax credits and deduction limits**
- Meals and entertainment limits, and limits affecting passenger vehicles, are held as versioned, effective-dated rules with a source and verification date.
- The product applies them as labelled estimates and flags the transaction for review. It does not present them as final.

**Capital assets**
- A purchase classified as capital goes to a capital asset register: description, acquisition date, cost, tax paid, supplier, suggested capital cost allowance class, disposal date and proceeds.
- The MVP records the asset and posts it to a balance sheet account. It does not calculate capital cost allowance. The register is included in the year-end package for the accountant.

**Prepaid expenses**
- A flag and service period on expenses that span fiscal years, surfaced in the year-end checklist. No automatic allocation in the MVP.

---

# PART 12 — VEHICLE AND MILEAGE

Build a dedicated vehicle and mileage module.

## 12.1 Vehicle management

Fields:

- Vehicle name.
- Make.
- Model.
- Year.
- Ownership.
- Purchase date.
- Lease date.
- Annual kilometres.
- Business kilometres.
- Personal kilometres.
- Notes.

Ownership types:

- Personally owned.
- Corporation owned.
- Leased.
- Other.

## 12.2 Mileage log

Fields:

- Date.
- Vehicle.
- Start location.
- Destination.
- Purpose.
- Client.
- Contract.
- Starting odometer.
- Ending odometer.
- Distance.
- Business distance.
- Notes.

Automatically calculate kilometres.

Validate the odometer.

## 12.3 Annual reporting

Calculate:

- Total annual kilometres.
- Business kilometres.
- Personal kilometres.
- Business-use percentage.
- Related expenses.
- Reimbursement summaries.

## 12.4 Mileage rules

Distinguish:

- Actual vehicle operating expenses.
- Business-use allocations.
- Personal-use allocations.
- Mileage reimbursements.
- Corporation-owned vehicles.
- Personal vehicles.
- Lease expenses.
- Vehicle loan interest.
- Capital cost considerations.

Do not deduct loan principal as an ordinary expense.

Do not hardcode annual mileage rates.

Make rates configurable and effective-dated.

Clearly indicate when vehicle tax treatment needs professional review.

## 12.5 Added in v2 — Reimbursement postings and mobile capture

- A per-kilometre allowance paid for business use of a personally owned vehicle is calculated from effective-dated rates and posts as a vehicle expense with a credit to the shareholder loan or an employee reimbursement payable.
- The product must not allow both a per-kilometre allowance and actual operating expenses to be claimed for the same vehicle and period without a visible warning for accountant review.
- Mileage log entries are designed to accept GPS-recorded trips from the mobile app (Part 37): start and end coordinates, recorded distance, and a "source" of manual or GPS. A GPS trip is always editable and always needs a business purpose before it counts.

---

# PART 13 — PAYROLL AND OWNER COMPENSATION

Create a payroll and compensation module with careful Canadian treatment.

## 13.1 Keep salary and dividends separate

This is mandatory.

Salary is employment compensation.

Dividends are shareholder distributions.

Do not treat dividends as payroll wages.

Do not calculate payroll CPP, EI, or tax withholding against dividends as though they were salary.

## 13.2 Employee management

Fields:

- Name.
- Email.
- Employment type.
- Role.
- Employment dates.
- Province of employment.
- Pay frequency.
- Compensation arrangement.
- Salary or hourly rate.
- Status.

Avoid unnecessary collection of sensitive personal information.

Do not store SIN information in the initial MVP unless a documented requirement justifies it.

## 13.3 Payroll recordkeeping

Support payroll runs with:

- Pay period.
- Payment date.
- Gross salary.
- Federal tax withheld.
- Provincial tax withheld.
- CPP.
- Additional CPP.
- EI where applicable.
- Other deductions.
- Net pay.
- Employer CPP.
- Employer EI.
- Employer benefits.
- Total payroll cost.
- Remittance status.
- Payroll status.

Statuses:

- Draft.
- Reviewed.
- Approved.
- Paid.
- Reversed.

Provide payroll history and YTD summaries.

## 13.4 Payroll calculation boundaries

A reliable Canadian payroll calculator requires current rates, annual maximums, province-specific rules, ownership considerations, and eligibility conditions.

Build a versioned calculation architecture.

Use current official CRA sources.

Do not hardcode one year's tax tables indefinitely.

Do not claim that a simple custom formula produces authoritative CRA payroll results.

For the MVP, support reliable payroll recordkeeping and user-entered deductions.

Only introduce automatic payroll estimates once the underlying rules have been independently validated.

Where estimates are available, disclose their source, tax year, applicable province, calculation date, and limitations.

Do not assume that a shareholder is automatically eligible for EI or EI-exempt.

Track eligibility as a reviewable field.

Do not create official tax slips unless all required statutory and validation requirements are satisfied.

## 13.5 Dividends

Separate module.

Fields:

- Shareholder.
- Declaration date.
- Payment date.
- Gross dividend.
- Eligible/non-eligible classification.
- Tax year.
- Payment reference.
- Resolution document.
- T5 preparation status.
- Notes.

Dividends must not be recorded as deductible payroll expenses.

## 13.6 Added in v2 — Shareholders, remittances and advisories

**Shareholders**
- Shareholders are records, not a name typed on each dividend: name, share class, ownership percentage, effective dates, and whether they are also an employee.
- Share classes are kept minimal: class name and whether it is voting. NorthLedger is not a corporate minute book.

**Dividend settlement**
- A declared dividend reduces retained earnings and creates a dividend payable.
- It is settled either by a bank payment or by a credit to the shareholder's loan account. Both must be supported.

**Payroll remittances**
- Source deductions and employer contributions accumulate in liability accounts.
- The product tracks what is owed, the remittance due date according to the corporation's remitter type (a configurable setting), and payments made.

**Personal services business advisory**
- Where a corporation has essentially one client and no employees other than the owner, show an informational advisory explaining that the personal services business rules may be relevant and should be discussed with an accountant.
- This is an advisory driven by simple facts. It is never a determination.

**Shareholder loan advisory**
- Where a shareholder owes the corporation at a fiscal year-end, show an advisory that amounts owed by a shareholder can have tax consequences if not repaid in time, and should be reviewed with an accountant.

---

# PART 14 — GST/HST MANAGEMENT

Build a dedicated GST/HST area.

Support:

- Registration status.
- GST/HST number.
- Effective date.
- Filing frequency.
- Reporting periods.
- Tax collected.
- Tax paid.
- Potential ITCs.
- Net tax estimate.
- Filing status.
- Payment and refund tracking.

## 14.1 Province-aware tax rules

Do not hardcode a single GST/HST rate.

Create versioned tax configuration with:

- Jurisdiction.
- Province.
- Tax type.
- Rate.
- Effective date.
- Expiration date.
- Place-of-supply considerations.
- Tax classification.
- Official source.
- Verification date.

Distinguish:

- Taxable.
- Zero-rated.
- Exempt.

Support partial business-use ITCs where applicable.

Do not assume every expense generates an ITC.

## 14.2 GST/HST dashboard

Display:

- Tax collected.
- Tax paid.
- Potential input tax credits.
- Estimated net amount.
- Reporting period.
- Filing due date.
- Filing status.

The small-supplier threshold should be advisory and configurable.

Do not make definitive registration determinations without the required facts.

## 14.3 Added in v2 — Quick Method, place of supply and returns

**Accounting method**
- A corporation's GST/HST accounting method is a dated setting: regular or Quick Method.
- Under the regular method, net tax is tax collected less eligible input tax credits.
- Under the Quick Method, the corporation still charges the normal rate, remits a reduced percentage of tax-included revenue, and generally does not claim input tax credits on operating expenses (credits on eligible capital purchases remain). The remittance rates, the first-dollars credit and the eligibility threshold are versioned rules taken from the official CRA guide and verified, never hardcoded.
- The difference between tax collected and tax remitted under the Quick Method is income and must be posted as such.
- Changing method takes effect from a period start, never mid-period.

**Place of supply**
- The rate charged on an invoice is determined by place-of-supply rules, which for services generally depends on the client's location, not the contractor's. An Ontario contractor billing an Alberta client does not charge the Ontario rate.
- The product proposes a rate from the client's province and the versioned rate table, shows why, and lets the user override with a recorded reason.
- Supplies to non-residents may be zero-rated. This is a flagged, accountant-review decision, not an automatic one.

**Period worksheet**
- For each filing period, produce a worksheet that follows the structure of the CRA return (sales and revenue, tax collected, adjustments, input tax credits, net tax), built from the ledger, with drill-down to source transactions.
- Recording a period as filed locks it (Part 35). Later corrections go in the next open period as adjustments.

**Instalments**
- Annual filers may owe instalments. Track them as configurable reminders and recorded payments. Do not calculate the required amount in the MVP.

---

# PART 15 — FINANCIAL REPORTING AND ACCOUNTING FOUNDATION

Reports must be trustworthy.

Do not independently calculate slightly different financial totals in multiple dashboard components.

Build a consistent financial data architecture.

## 15.1 Core reports

### Profit and Loss
- Revenue.
- Cost of goods sold.
- Operating expenses.
- Payroll expenses.
- Employer contributions.
- Other income.
- Other expenses.
- Net profit or loss.

### Expense report
- By category.
- By supplier.
- By month.
- By tax year.
- By business-use percentage.
- By receipt status.
- By tax treatment.

### Income report
- By client.
- By contract.
- By month.
- By year.
- Outstanding invoices.
- Payments received.

### Compensation report
- Salary.
- Payroll deductions.
- Employer costs.
- Dividends.
- YTD totals.

### Vehicle report
- Total kilometres.
- Business kilometres.
- Personal kilometres.
- Business-use percentage.
- Vehicle expenses.

### GST/HST report
- Tax collected.
- Tax paid.
- Potential ITCs.
- Net position.
- Filing period.

## 15.2 Accountant-ready year-end package

Generate a professional export containing:

- Income summary.
- Expense summary.
- Transaction listing.
- Expense category breakdown.
- Receipt index.
- Payroll summary.
- Dividend summary.
- GST/HST summary.
- Mileage report.
- Client list.
- Contract list.
- Outstanding invoices.
- Capital asset information where supported.
- Supporting documentation.

Provide CSV and PDF exports.

Reports must have:

- Corporation information.
- Selected tax year.
- Reporting period.
- Generation timestamp.
- Clear totals.
- Currency.
- Appropriate calculation notes.

These are supporting financial records, not filed tax returns.

## 15.3 Ledger architecture

Evaluate and implement an appropriately scoped accounting foundation.

For a commercial financial platform, strongly consider an internal double-entry ledger from the beginning.

Potential tables:

- Chart of accounts.
- Journal entries.
- Journal lines.
- Source transaction references.
- Reversal entries.

Requirements:

- Every posted journal entry balances.
- Posted entries are immutable.
- Corrections use reversing or adjustment entries.
- Transactions post atomically.
- Duplicate postings are prevented.
- Audit history is preserved.
- Reports derive from consistent records.

Do not implement an incomplete ledger merely to claim that double-entry bookkeeping exists.

If a simplified MVP transaction model is selected, Fable must review and approve the migration path toward a full ledger.

Clearly distinguish:

- Cash movement.
- Invoiced revenue.
- Revenue recognition.
- Expense recognition.
- Payroll.
- Dividends.
- Tax liabilities.
- Receivables.
- Payables.

## 15.4 Added in v2 — Ledger decision and additional reports

**Decision**

NorthLedger uses an internal double-entry ledger from the first financial feature. This is the default position going into the Phase 0 review. If Fable recommends otherwise, it must show how a balance sheet, a shareholder loan balance, GST/HST liabilities and period locking would be produced reliably without one.

**Chart of accounts**
- Ship a default chart of accounts for a Canadian-controlled private corporation run by a contractor: bank, receivables, GST/HST payable and receivable, payroll liabilities, shareholder loan, capital assets, share capital, retained earnings, dividends, revenue, and expense accounts matching the default categories in Part 11.
- Each account carries a GIFI code mapping so year-end figures can be handed to an accountant in the form the corporate return uses. Take GIFI codes from the official CRA publication and verify them. Do not invent codes. Unmapped accounts are listed as unmapped.
- Users may add and rename accounts. System accounts that postings depend on cannot be deleted.

**Additional core reports**

### Balance Sheet
- Assets, liabilities and equity at a date, with comparatives.

### Trial Balance
- Every account with debit and credit totals for a period. Must sum to zero.

### General Ledger
- Every journal line by account for a period, with drill-through to the source document.

### Accounts receivable aging
- Current, 1 to 30, 31 to 60, 61 to 90, over 90 days, by client.

### Shareholder loan statement
- Opening balance, every movement with its source, closing balance, per shareholder.

### Capital asset register
- Additions and disposals in the year.

**Consistency rules**
- Net income on the Profit and Loss equals the movement in retained earnings before dividends.
- Receivables on the Balance Sheet equal the aging report total.
- GST/HST on the Balance Sheet equals the GST/HST report.
- These are automated tests, not intentions.

**Year-end package additions**
- Trial balance, general ledger, balance sheet, shareholder loan statement, GIFI-mapped summary, capital asset register, list of items flagged for accountant review, and list of open foreign-currency balances.

---

# PART 16 — DOCUMENT MANAGEMENT

Build a central document library.

Document types:

- Contracts.
- Invoices.
- Receipts.
- Payroll documents.
- Corporate documents.
- Insurance.
- Tax records.
- Bank statements.
- Mileage documents.
- Other.

Features:

- Upload.
- Preview.
- Download.
- Rename.
- Search.
- Filter.
- Tags.
- Related client.
- Related contract.
- Related transaction.
- Upload date.
- Uploader.
- Version history where appropriate.

Use private Supabase Storage.

No public financial document URLs.

All access must be tenant-authorized.

---

# PART 17 — TASKS AND REMINDERS

Support tasks for:

- Invoice follow-ups.
- Contract renewals.
- Client meetings.
- GST/HST deadlines.
- Payroll remittances.
- Corporate filing reminders.
- Insurance renewals.
- Accountant meetings.
- Document requests.
- General business activities.

Task fields:

- Title.
- Description.
- Assigned user.
- Due date.
- Priority.
- Status.
- Client.
- Contract.
- Reminder configuration.

Include an agenda or calendar view.

Make statutory deadlines configurable and verifiable.

---

# PART 18 — DATABASE DESIGN

Design a properly normalized PostgreSQL schema.

Use UUID primary keys where appropriate.

Use:

- Foreign keys.
- Check constraints.
- Unique constraints.
- Composite tenant-scoped relationships.
- Appropriate indexes.
- Migration files.
- Generated TypeScript types.

Proposed initial tables:

## Identity and workspace

`profiles`
- id
- full_name
- email
- avatar_url
- timezone
- locale
- created_at
- updated_at

`workspaces`
- id
- name
- slug
- owner_user_id
- status
- settings
- created_at
- updated_at

`workspace_members`
- id
- workspace_id
- user_id
- role
- invitation_status
- invited_by
- invited_at
- joined_at

`corporations`
- id
- workspace_id
- legal_name
- operating_name
- business_number
- jurisdiction
- province
- incorporation_date
- fiscal_year_start
- fiscal_year_end
- currency
- accounting_method
- address
- gst_hst_registration
- gst_hst_number
- gst_hst_effective_date
- filing_frequency
- payroll_account_status
- settings
- status

## Clients and contracts

`clients`
- id
- corporation_id
- company_name
- email
- phone
- website
- billing_address
- payment_terms
- currency
- tax_information
- notes
- status

`client_contacts`
- id
- corporation_id
- client_id
- name
- email
- phone
- position
- is_primary

`contracts`
- id
- corporation_id
- client_id
- contract_number
- title
- description
- contract_type
- billing_model
- start_date
- end_date
- hourly_rate
- daily_rate
- fixed_amount
- currency
- billing_frequency
- payment_terms
- recurring_settings
- renewal_reminder
- status

## Invoicing

`invoices`
- id
- corporation_id
- client_id
- contract_id
- invoice_number
- issue_date
- due_date
- service_period_start
- service_period_end
- currency
- subtotal
- tax_total
- total
- amount_paid
- balance_due
- status
- notes
- sent_at
- created_by

`invoice_lines`
- id
- corporation_id
- invoice_id
- description
- quantity
- unit_price
- line_total
- tax_code
- tax_rate

`payments`
- id
- corporation_id
- invoice_id
- payment_date
- amount
- currency
- payment_method
- reference
- notes
- created_by

`income_entries`
- id
- corporation_id
- source_type
- source_id
- transaction_date
- description
- amount
- currency
- client_id
- contract_id
- category_id

Ensure reporting does not count both an invoice and its payment as duplicate revenue.

## Expenses

`expense_categories`
- id
- corporation_id
- parent_id
- name
- description
- category_type
- default_tax_treatment
- is_system
- is_active

`expenses`
- id
- corporation_id
- supplier
- supplier_reference
- expense_date
- description
- category_id
- amount_before_tax
- tax_amount
- total_amount
- currency
- exchange_rate
- tax_code
- itc_eligible
- itc_eligible_percentage
- business_use_percentage
- deductible_percentage
- expense_classification
- payment_method
- payment_date
- client_id
- contract_id
- vehicle_id
- receipt_status
- notes
- status
- created_by

## Vehicles

`vehicles`
- id
- corporation_id
- name
- make
- model
- year
- ownership_type
- purchase_date
- total_annual_km
- business_annual_km

`mileage_logs`
- id
- corporation_id
- vehicle_id
- trip_date
- start_location
- end_location
- purpose
- client_id
- contract_id
- odometer_start
- odometer_end
- distance_km
- business_distance_km
- notes
- created_by

`vehicle_rate_rules`
- id
- jurisdiction
- tax_year
- effective_date
- rate_type
- rate
- official_source

## Payroll and dividends

`employees`
- id
- corporation_id
- full_name
- email
- employee_type
- province_of_employment
- start_date
- end_date
- pay_frequency
- status

`payroll_profiles`
- id
- corporation_id
- employee_id
- salary_amount
- hourly_rate
- ownership_percentage
- ei_eligibility_review_status
- effective_date
- settings

`payroll_runs`
- id
- corporation_id
- pay_period_start
- pay_period_end
- payment_date
- tax_year
- status
- total_gross
- total_deductions
- total_net
- total_employer_cost
- created_by

`payroll_run_items`
- id
- corporation_id
- payroll_run_id
- employee_id
- gross_wages
- federal_tax
- provincial_tax
- cpp
- cpp2
- ei
- other_deductions
- net_pay
- employer_cpp
- employer_ei
- calculation_version

`dividend_distributions`
- id
- corporation_id
- shareholder_name
- declaration_date
- payment_date
- dividend_type
- gross_amount
- tax_year
- payment_reference
- supporting_document_id
- t5_status
- notes
- created_by

## GST/HST

`tax_jurisdictions`
- id
- country
- province
- tax_type
- tax_name
- rate
- effective_from
- effective_to
- source_url
- verified_at

`tax_profiles`
- id
- corporation_id
- tax_year
- jurisdiction
- tax_settings
- filing_frequency

`gst_hst_periods`
- id
- corporation_id
- period_start
- period_end
- filing_due_date
- tax_collected
- potential_itcs
- estimated_net_tax
- filed_status
- paid_status
- notes

`tax_rule_versions`
- id
- jurisdiction
- tax_year
- rule_type
- configuration
- source_url
- effective_from
- effective_to
- verified_at
- approval_status

## Documents and operations

`documents`
- id
- corporation_id
- workspace_id
- document_type
- file_name
- storage_path
- content_type
- file_size
- related_entity_type
- related_entity_id
- uploaded_by
- uploaded_at
- metadata

`tasks`
- id
- corporation_id
- title
- description
- assigned_user_id
- due_date
- priority
- status
- client_id
- contract_id
- reminder_at
- created_by

`notifications`
- id
- workspace_id
- user_id
- title
- message
- notification_type
- read_at
- created_at

`audit_logs`
- id
- workspace_id
- corporation_id
- actor_user_id
- action
- entity_type
- entity_id
- metadata
- created_at

`plans`
- id
- name
- description
- price_monthly
- price_annual
- currency
- entitlements
- is_active

`subscriptions`
- id
- workspace_id
- provider
- provider_customer_id
- provider_subscription_id
- plan_id
- status
- current_period_start
- current_period_end

Add ledger tables if approved by the architecture review.

## Database requirements

- Use appropriate tenant ownership.
- Enforce foreign-key relationships.
- Prevent cross-tenant associations.
- Implement RLS.
- Index membership lookups.
- Use NUMERIC for money.
- Avoid unnecessary JSONB.
- Maintain migrations.
- Provide seed data for development only.
- Never mix demo records with production customer records.

Fable must review the final schema before implementation.

## Added in v2 — Schema additions and corrections

The table list above is a starting point. Phase 0 must produce the final schema. It must include the following and resolve the issues listed.

### New tables

`shareholders`
- id, corporation_id, name, share_class, ownership_percentage, is_employee, effective_from, effective_to

`suppliers`
- id, corporation_id, name, default_category_id, default_tax_code, tax_number, status

`bank_accounts`
- id, corporation_id, name, account_type (chequing, savings, credit_card, other), institution, last_four, currency, ledger_account_id, status

`bank_transactions` (designed now, populated by imports in a later phase)
- id, corporation_id, bank_account_id, posted_date, description, amount, import_batch_id, matched_entity_type, matched_entity_id, status

`time_entries`
- id, corporation_id, contract_id, entry_date, quantity, unit, description, is_billable, status, invoice_line_id, created_by

`credit_notes` and `credit_note_lines`
- mirror invoices and invoice_lines, with original_invoice_id

`number_sequences`
- id, corporation_id, sequence_type (invoice, credit_note, contract), prefix, next_value, format

`accounts` (chart of accounts)
- id, corporation_id, code, name, account_type, parent_id, gifi_code, is_system, is_active

`journal_entries`
- id, corporation_id, entry_date, description, source_type, source_id, idempotency_key, status, reverses_entry_id, fiscal_period_id, posted_by, posted_at

`journal_lines`
- id, corporation_id, journal_entry_id, account_id, debit, credit, currency, foreign_amount, exchange_rate, client_id, contract_id, tax_code

`fiscal_periods`
- id, corporation_id, period_start, period_end, period_type, status (open, locked), locked_by, locked_at, lock_reason

`capital_assets`
- id, corporation_id, description, acquisition_date, cost, tax_paid, supplier_id, suggested_cca_class, disposal_date, disposal_proceeds, source_expense_id

`corporation_members`
- id, workspace_member_id, corporation_id, role_override

`invitations`
- id, workspace_id, email, role, token_hash, expires_at, accepted_at, invited_by, status

`import_batches`
- id, corporation_id, import_type, file_name, row_count, status, created_by, reversed_at

`job_runs`
- id, job_name, corporation_id, idempotency_key, started_at, finished_at, status, details

`platform_staff` and `support_access_grants`
- staff identity separate from tenant membership; grants are time-limited, name the workspace, and are audited

`device_tokens`
- id, user_id, platform, token, last_seen_at

### Corrections to the tables listed above

- **Every tenant-owned table carries `workspace_id` and `corporation_id`**, with composite foreign keys so a child row cannot reference a parent in another corporation. RLS policies use these columns directly with supporting indexes.
- **Every table has `created_at`, `updated_at`** and, where users edit it, `created_by` and `updated_by`.
- **`clients`** needs a `name` and the `tax_identifier` field described in Part 9.
- **`contracts`** is missing `monthly_retainer` and `expected_hours` from Part 9.
- **`expenses.supplier`** becomes `supplier_id`. Add `paid_by_type`, `paid_from_bank_account_id`, `paid_by_shareholder_id`, `review_status`, `updated_by`.
- **`payments`** gains `bank_account_id` and may apply to more than one invoice through an allocation table.
- **`dividend_distributions.shareholder_name`** becomes `shareholder_id`. Add `settlement_method`.
- **Stored derived totals** (`invoices.amount_paid`, `invoices.balance_due`, totals on `payroll_runs` and `gst_hst_periods`, annual kilometres on `vehicles`) must either be computed from source rows, or be maintained by the database in the same transaction as the change and covered by a consistency test. A period's figures are snapshotted when the period is locked.
- **`income_entries`** is reconsidered. With a ledger, revenue is a set of journal lines. Keep a separate table only for other income that has no invoice, and make sure nothing reports revenue from both places.
- **Polymorphic references** (`documents.related_entity_type/id`, `income_entries.source_type/id`) cannot be protected by foreign keys. Prefer explicit link tables per relationship, or enforce the tenant match in a constraint trigger and test it.
- **`audit_logs`** is append-only. No role can update or delete it. Financial changes also record before and after values.
- **Invitations** move out of `workspace_members` into their own table with a hashed, single-use, expiring token.
- **Tax rule tables** (`tax_jurisdictions`, `tax_rule_versions`, `vehicle_rate_rules`) are global reference data: readable by all, writable only by platform staff through migrations or an admin function, never by tenants.
- **Soft delete and retention:** financial records are never hard-deleted by users. Define archived and voided states. See Part 36 for retention.
- **JSONB** (`settings`, `metadata`, `recurring_settings`, `tax_settings`, `configuration`, `entitlements`) is acceptable for genuinely variable configuration. Anything queried, reported on or used in authorization gets real columns.

---

# PART 19 — PREMIUM UI AND DESIGN SYSTEM

This is a critical commercial requirement.

I do not want NorthLedger to look like a generic AI-generated dashboard or an unmodified shadcn template.

I want a luxury, sophisticated, meticulously designed SaaS application.

The quality should be comparable to a bespoke $10,000+ software design engagement.

## 19.1 Visual identity

Design direction:

**Quiet Luxury meets Modern Financial Technology.**

Suggested visual language:

- Deep midnight navy.
- Charcoal.
- Warm ivory.
- Muted slate.
- Refined emerald.
- Restrained neutral accents.

Use a thoughtful palette rather than random colours.

Avoid:

- Neon gradients.
- Excessive glassmorphism.
- Random shadows.
- Overly rounded cards.
- Generic AI dashboard layouts.
- Unnecessary decorative graphics.

## 19.2 Typography

Use a premium typography system.

Define clear hierarchies for:

- Page titles.
- Section headings.
- Financial metrics.
- Table headings.
- Supporting text.
- Labels.
- Metadata.

Use tabular numerals for financial information where appropriate.

## 19.3 Application shell

Desktop:

- Refined sidebar.
- Main content.
- Top navigation.
- Corporation switcher.
- Date filters.
- Notifications.
- User profile.

Mobile:

- Responsive navigation.
- Drawer or compact bottom navigation.
- Touch-friendly actions.
- Adapted tables.
- Easy receipt upload.

## 19.4 Navigation

```text
NORTHLEDGER

Workspace
  Dashboard

Business
  Clients
  Contracts
  Invoices
  Income

Finances
  Expenses
  Mileage
  Payroll
  Dividends
  GST/HST

Insights
  Reports
  Tax Centre

Organization
  Documents
  Tasks & Calendar
  Team

Settings
  Corporation Settings
  Workspace Settings
  Profile
  Subscription
```

Do not show unimplemented functionality as though it works.

## 19.5 Dashboard visual quality

Use:

- Balanced financial metric groups.
- Purposeful charts.
- Excellent typography.
- Subtle dividers.
- Refined data tables.
- Contextual actions.
- Useful empty states.
- Skeleton loaders.
- Thoughtful status indicators.

Do not overfill the dashboard with cards.

## 19.6 Interactions

Implement:

- Smooth but restrained animations.
- Useful hover states.
- Keyboard focus.
- Accessible dialogs.
- Toast notifications.
- Confirmations.
- Inline validation.
- Loading states.
- Error states.
- Empty states.

Respect reduced motion.

## 19.7 Design tokens

Centralize:

- Colours.
- Fonts.
- Spacing.
- Radii.
- Borders.
- Shadows.
- Elevation.
- Transitions.
- Responsive breakpoints.

Avoid repeated custom CSS.

## 19.8 Dark mode

Create a properly designed dark mode.

Do not simply invert colours.

Ensure readability, data visualization contrast, and accessible forms.

## 19.9 Accessibility

Target WCAG 2.2 AA where applicable.

Support:

- Keyboard navigation.
- Screen readers.
- Proper labels.
- Semantic elements.
- Strong contrast.
- Focus indicators.
- Mobile touch targets.
- Reduced motion.

## 19.10 Visual quality assurance

Use browser automation and screenshots where available.

Review:

- Desktop.
- Tablet.
- Mobile.
- Dark mode.
- Light mode.
- Forms.
- Tables.
- Dialogs.
- Charts.
- Loading states.
- Empty states.

Fix inconsistencies.

Do not declare design complete merely because a page renders.

---

# PART 20 — PUBLIC MARKETING WEBSITE

Build a separate public-facing marketing experience.

Pages:

- Home.
- Features.
- Pricing.
- About.
- Contact.
- Login.
- Register.
- Privacy Policy.
- Terms of Service.

## Homepage messaging

Headline:

**Your corporation deserves a better financial system.**

Supporting text:

Manage contracts, invoices, expenses, compensation, and financial records from one secure workspace.

Include:

- Premium hero.
- Realistic product screenshots.
- Feature highlights.
- Contractor-specific benefits.
- Security messaging.
- Pricing section.
- Clear conversion actions.

Do not invent customer testimonials, client counts, certifications, or partnerships.

Build a professional public website with strong SEO and performance.

---

# PART 21 — FUTURE SAAS MONETIZATION

Prepare the application for subscriptions.

Potential plans:

### Starter
- One corporation.
- Basic income and expense tracking.
- Limited reports.

### Professional
- Advanced reporting.
- Mileage.
- Payroll history.
- Additional storage.

### Business
- Team members.
- Multiple corporations.
- Collaboration.
- Advanced financial insights.

### Accountant
- Multiple client corporations.
- Bookkeeper access.
- Accountant-oriented reports.

These are initial concepts, not finalized pricing.

## Stripe architecture

Prepare for:

- Stripe Checkout.
- Customer portal.
- Monthly plans.
- Annual plans.
- Trials.
- Renewals.
- Failed payments.
- Cancellation.
- Webhooks.
- Idempotency.
- Subscription synchronization.

Centralize plan entitlements.

Do not hardcode subscription restrictions in individual components.

Do not trust the frontend to determine payment status.

Implement billing after core financial functionality is stable.

## Added in v2 — Monetization decisions

- **Sell on the web first.** Subscriptions are purchased on the website through Stripe. The mobile apps are companions that existing subscribers sign in to. Before building any purchase or upgrade flow inside the apps, verify the current Apple and Google billing rules from the official sources. They change, and they decide whether in-app purchase is required and what the apps are allowed to link to.
- **Accountant seats are free and unlimited.** Accountants and bookkeepers are the growth channel: one can bring many clients. Consider a referral arrangement later.
- **Charge tax correctly on NorthLedger's own subscriptions.** The business selling NorthLedger has its own GST/HST obligations. Evaluate the payment provider's tax tooling and confirm the registration position with an accountant before going live.
- **Trials convert on value, not on a countdown.** The trial should reach a moment of real value quickly: first invoice sent, first receipt captured, first dashboard with real numbers.
- **A lapsed subscription never holds data hostage.** Read-only access and full export remain available.
- **Entitlements exist from Phase 2**, even while everything is free, so plan limits are a configuration change and not a refactor.
- **Pricing is a hypothesis.** Validate it with real contractors before building plan tiers in detail. See Part 38.

---

# PART 22 — SECURITY AND PRIVACY

NorthLedger will hold confidential corporate financial information.

Security is a primary product requirement.

## 22.1 Authentication

- Secure sessions.
- MFA support.
- Verified email.
- Server-side authorization.
- Secure recovery.
- Rate limiting.
- Invitation verification.

## 22.2 Database

- RLS on all exposed tenant data.
- Membership validation.
- Correct indexes.
- Secure privileged functions.
- No service-role access in browsers.
- Cross-tenant tests.

## 22.3 File security

- Private buckets.
- Type validation.
- File-size limits.
- Server-side validation.
- Tenant-aware storage access.
- Signed download URLs where suitable.
- Malware scanning integration where appropriate.

## 22.4 Application security

Protect against:

- SQL injection.
- XSS.
- CSRF.
- Broken access control.
- IDOR.
- Session compromise.
- Unauthorized downloads.
- Unsafe redirects.
- Brute force.
- Mass assignment.
- Webhook forgery.

Use suitable security headers and Content Security Policy.

## 22.5 Auditability

Log significant events:

- Login/security events.
- Invitations.
- Role changes.
- Corporation setting changes.
- Expense modifications.
- Invoice modifications.
- Payroll events.
- Dividend events.
- Financial reversals.
- Document changes.
- Exports.
- Ownership changes.

Include actor, tenant, action, entity, timestamp, and appropriate metadata.

Do not log credentials or sensitive tokens.

## 22.6 Privacy

Consider applicable Canadian privacy obligations, including PIPEDA and relevant provincial laws.

Implement:

- Data minimization.
- Consent.
- Access requests.
- Correction requests.
- Export.
- Secure deletion.
- Retention.
- Incident response.
- Vendor management.

Do not claim regulatory compliance or certification without verification.

## 22.7 Backup and recovery

Plan:

- Database backups.
- Point-in-time recovery where available.
- Storage backup.
- Staging and production separation.
- Restore tests.
- Disaster recovery documentation.

Do not describe recovery as verified until an actual restoration has been tested.

## 22.8 Added in v2 — Residency, retention, support access and legal review

- **Data residency:** production data and files are hosted in Canada. Maintain a list of every vendor that processes customer data, what it receives and where it is stored.
- **Retention versus deletion:** Canadian businesses must generally keep books and records for six years from the end of the tax year they relate to. Verify the current rule from the official source. Deletion workflows must tell the user what this means for them, offer a complete export first, and distinguish closing an account from destroying statutory records. NorthLedger's own retention schedule is documented.
- **Support access:** see Part 36. No standing staff access to tenant data.
- **Commercial email:** marketing and reminder emails follow Canadian anti-spam requirements: consent, sender identification, working unsubscribe.
- **Legal documents:** Terms of Service, Privacy Policy and in-product disclaimers generated during development are drafts. They are marked as drafts until a lawyer has reviewed them.
- **Sensitive fields:** no SIN, no full bank account numbers, no card numbers stored. Business numbers and GST/HST numbers are treated as confidential.
- **Dependency and secret hygiene:** automated dependency vulnerability checks and secret scanning in CI.

---

# PART 23 — CANADIAN CRA AND TAX REFERENCE REQUIREMENTS

Canada is the initial market.

Ontario is the initial default jurisdiction.

Use current official CRA sources.

Start with:

Business expenses:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/sole-proprietorships-partnerships/business-expenses.html

Operating expenses:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/small-businesses-self-employed-income/business-income-tax-reporting/business-expenses/types-operating-expenses.html

Vehicle expenses:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/small-businesses-self-employed-income/business-income-tax-reporting/business-expenses/motor-vehicle-expenses.html

Current and capital expenses:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/sole-proprietorships-partnerships/business-expenses/current-capital-expenses.html

GST/HST registration:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/register-account.html

GST/HST rates:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate.html

Input tax credits:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/calculate-prepare-report/input-tax-credit.html

Payroll calculator:

https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/payroll-deductions-online-calculator.html

Payroll deduction tables:

https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/t4032-payroll-deductions-tables.html

CPP and EI:

https://www.canada.ca/en/revenue-agency/services/tax/canada-pension-plan-cpp-employment-insurance-ei-rulings/cpp-ei-explained.html

Verify sources and current versions during implementation.

## Important accounting distinctions

Never incorrectly represent:

- Capital purchases as immediately deductible operating expenses.
- Personal expenses as automatically deductible.
- Dividends as salaries.
- Loan principal as ordinary expense.
- GST/HST collected as revenue.
- Recoverable ITCs as ordinary deductible expenses.
- All meals as 100% deductible.
- All personal vehicle expenses as fully deductible business expenses.

## Versioned rules

Create configurable tax rules with:

- Jurisdiction.
- Tax year.
- Rule type.
- Rate or threshold.
- Effective date.
- Expiration date.
- Source.
- Verification date.
- Version.
- Approval status.

Do not hardcode tax calculations into UI components.

## Tax transparency

Every calculation or estimate should show:

- Jurisdiction.
- Tax year.
- Applicable rule version.
- Calculation date.
- Assumptions.
- Missing information.
- Verification status.
- Disclaimer.

Manual accountant overrides must have audit trails.

Do not attempt to build a complete Canadian corporate tax filing engine in the MVP.

NorthLedger is initially a financial management and recordkeeping platform, not a replacement for professional tax advice.

## Added in v2 — Corporate references

The links above are mostly the CRA pages written for sole proprietors and partnerships. NorthLedger's customers are corporations. In Phase 0, locate the current official pages for each of the following, record the URL and the date checked in `docs/tax-rules/CRA-REFERENCES.md`, and use them alongside the links above:

- T2 Corporation Income Tax Guide (T4012).
- General Index of Financial Information, GIFI (RC4088) — for mapping the chart of accounts.
- Capital cost allowance classes.
- Corporation instalment requirements.
- Quick Method of Accounting for GST/HST (RC4058).
- GST/HST place-of-supply rules.
- GST/HST return line guidance and filing and instalment due dates by filing frequency.
- Input tax credit restrictions, including meals and entertainment and passenger vehicles.
- Automobile deduction limits and prescribed per-kilometre rates for the relevant year.
- Payroll remitter types and due dates.
- Shareholder loans and benefits conferred on shareholders.
- Personal services business rules.
- T5 slip requirements for dividends.
- Books and records retention.

Do not rely on a URL or a figure from memory. If a page cannot be found or a rule cannot be verified, record it as unverified and keep the related feature in "recordkeeping only" mode.

Add to the accounting distinctions that must never be misrepresented:

- A shareholder's personal spending through the corporation as a business expense.
- A dividend credited to the shareholder loan as a salary or an expense.
- Quick Method remittances as if they were regular-method net tax.
- The contractor's own province as the automatic GST/HST rate for every client.

---

# PART 24 — APPLICATION FOLDER STRUCTURE

Revised in v2 to a monorepo so the web and mobile apps share one set of business logic. Adapt to the existing repository. Phase 0 confirms the final layout.

```text
northledger/
|
|-- apps/
|   |-- web/                          Next.js application
|   |   |-- public/
|   |   |   |-- branding/
|   |   |   |-- icons/
|   |   |-- src/
|   |       |-- app/
|   |       |   |-- (marketing)/
|   |       |   |-- (auth)/
|   |       |   |-- (dashboard)/
|   |       |   |   |-- dashboard/
|   |       |   |   |-- clients/
|   |       |   |   |-- contracts/
|   |       |   |   |-- time/
|   |       |   |   |-- invoices/
|   |       |   |   |-- expenses/
|   |       |   |   |-- mileage/
|   |       |   |   |-- payroll/
|   |       |   |   |-- dividends/
|   |       |   |   |-- shareholder-loan/
|   |       |   |   |-- gst-hst/
|   |       |   |   |-- reports/
|   |       |   |   |-- documents/
|   |       |   |   |-- tasks/
|   |       |   |   |-- team/
|   |       |   |   |-- settings/
|   |       |   |-- (admin)/              platform administration
|   |       |   |-- api/
|   |       |       |-- v1/               the API used by web and mobile
|   |       |-- components/
|   |       |   |-- ui/
|   |       |   |-- layout/
|   |       |   |-- charts/
|   |       |   |-- tables/
|   |       |   |-- forms/
|   |       |   |-- financial/
|   |       |-- features/                 UI and data hooks per feature
|   |       |-- server/                   service layer: auth, tenant resolution,
|   |       |                             permissions, repositories, storage, email, jobs
|   |       |-- styles/
|   |
|   |-- mobile/                       Expo application (Phase 9)
|
|-- packages/
|   |-- domain/                       pure TypeScript, no framework imports
|   |   |-- money/
|   |   |-- dates/
|   |   |-- accounting/               chart of accounts, posting rules, ledger
|   |   |-- invoicing/
|   |   |-- expenses/
|   |   |-- time/
|   |   |-- vehicles/
|   |   |-- payroll/
|   |   |-- dividends/
|   |   |-- tax/                      versioned GST/HST rules and calculations
|   |   |-- reporting/
|   |   |-- permissions/              the permission matrix
|   |-- validation/                   Zod schemas shared by forms and API
|   |-- api-client/                   typed client generated from the API description
|   |-- design-tokens/                colours, type, spacing for web and native
|   |-- config/                       shared lint, TypeScript and test config
|
|-- supabase/
|   |-- migrations/
|   |-- tests/                        pgTAP
|   |-- seed.sql                      development only
|
|-- tests/
|   |-- integration/
|   |-- e2e/
|   |-- api/                          API-only journeys with no browser
|
|-- docs/
|   |-- PRODUCT-SPEC.md
|   |-- architecture/
|   |-- database/
|   |-- security/
|   |-- financial-model/
|   |-- tax-rules/
|   |-- design/
|   |-- mobile/
|   |-- operations/
|   |-- legal/
|   |-- deployment/
|   |-- implementation/
|
|-- prompts/
|-- .claude/
|-- .github/workflows/
|-- .env.example
|-- CLAUDE.md
|-- README.md
```

Use clear module boundaries. Avoid unnecessarily large files. Nothing in `packages/domain` or `packages/validation` may import from `apps/`.

---

# PART 25 — IMPLEMENTATION ROADMAP

Revised in v2. Each phase has its own prompt in `prompts/` and runs in its own session. Every phase leaves the application working and tested. No phase starts until the previous one is complete, and the owner stop gates in `CLAUDE.md` are respected.

| Phase | Name | Main output | Owner gate |
|---|---|---|---|
| 0 | Architecture and Fable review | Architecture documents, final schema, review and reconciliation. No code. | **Yes** |
| 1 | Foundation | Monorepo, design system, app shell, marketing shell, money and date modules, CI. | |
| 2 | Authentication and tenant security | Auth, workspaces, corporations, roles, RLS, storage, API skeleton, audit log, cross-tenant tests. | **Yes** |
| 3 | Core business management | Onboarding, corporation settings, shareholders, clients, contracts, time tracking, suppliers, documents. | |
| 4 | Ledger and financial workflows | Chart of accounts, ledger, bank accounts, invoices, payments, credit notes, expenses, receipts, mileage, shareholder loan. | |
| 5 | Compensation and tax tracking | Payroll recordkeeping, dividends, GST/HST including Quick Method, period locking, year-end checklist. | |
| 6 | Reporting, dashboard, year-end package | All reports from one reporting layer, dashboard, accountant export. | |
| 7 | SaaS commercial features | Stripe, entitlements, tasks, scheduler jobs, notifications, CSV import, privacy operations, admin panel. | **Yes, before live billing** |
| 8 | PWA and mobile readiness | Mobile web polish, PWA, API completeness audit, API-only journey. | |
| 9 | Native iOS and Android apps | Expo app: receipts, expenses, mileage with GPS, time, offline queue, push. | **Yes, before store submission** |
| 10 | Launch readiness | Verification with evidence, restore test, security review, runbooks, legal and CPA checklists. | **Yes, before first paying customer** |

Sequencing rules:

- The ledger is built before any workflow that posts to it.
- Tenant isolation is proven before any financial data exists.
- Billing is built after the core financial product is stable.
- A tax calculation ships only once its rule source is verified. Until then the feature is recordkeeping only.
- Validation with real users (Part 38) runs alongside Phases 1 to 4, not after Phase 10.

---

# PART 26 — TESTING AND QA

Testing is mandatory.

## Unit tests

Test:

- Decimal arithmetic.
- Money formatting.
- Invoice totals.
- Tax rounding.
- Expense calculations.
- Business-use percentages.
- Mileage.
- GST/HST calculations.
- Payroll calculations where implemented.
- Fiscal years.
- Date boundaries.
- Permission functions.

## Integration tests

Test:

- Authentication.
- Workspace creation.
- Corporation creation.
- Membership.
- Role checks.
- Invoice persistence.
- Payment recording.
- Expense persistence.
- Receipt uploads.
- Document security.
- Report aggregation.
- Export generation.

## Multi-tenant security tests

Use at least two independent users and workspaces.

Verify User A cannot access User B's:

- Clients.
- Contracts.
- Invoices.
- Expenses.
- Receipts.
- Documents.
- Payroll.
- Dividends.
- Corporation settings.

Test:

- Unauthorized reads.
- Unauthorized writes.
- Record ID manipulation.
- Storage path manipulation.
- Role escalation.
- Removed member access.
- Unauthorized exports.

Perform tests through actual authenticated database requests.

Do not rely only on UI testing.

## Playwright workflows

### Workflow 1
Register, create workspace, create corporation, complete onboarding.

### Workflow 2
Create client, contact, contract, and supporting document.

### Workflow 3
Create invoice, generate PDF, record partial payment, verify outstanding balance.

### Workflow 4
Create expense, assign category, upload receipt, record business-use percentage.

### Workflow 5
Add vehicle, record trip, verify mileage.

### Workflow 6
Record salary and dividend separately, verify reporting.

### Workflow 7
Generate reports and verify CSV/PDF totals.

### Workflow 8
Invite Bookkeeper and Viewer, verify role restrictions.

## Added in v2 — Additional tests

**Ledger invariants (database tests)**
- Every posted entry balances.
- Posted entries and their lines cannot be updated or deleted.
- The same source document cannot post twice.
- Nothing posts into a locked period.
- The trial balance sums to zero after any scripted sequence of transactions.

**Financial consistency**
- Receivables in the ledger equal the sum of open invoice balances.
- GST/HST payable in the ledger equals the GST/HST report.
- Dashboard figures equal report figures for the same period.
- Profit and Loss, Balance Sheet and Trial Balance agree with each other.

**New behaviour**
- Two invoices issued concurrently receive different numbers.
- A time entry cannot be invoiced twice.
- An expense paid personally appears on the shareholder loan statement.
- A dividend never touches an expense account or a payroll table.
- GST/HST: regular versus Quick Method, place of supply by client province, rate changes on an effective date, monthly, quarterly and annual periods, non-calendar fiscal years.
- Foreign-currency invoice paid at a different rate produces the expected realized gain or loss.
- Corporation-level access: a member limited to Corporation 1 cannot see Corporation 2 in the same workspace.
- Accountant role: can post adjustments and lock periods; cannot manage team or billing.

**API**
- Contract tests for every endpoint.
- A complete user journey using only the API, with no browser.
- A test that fails if any API route skips tenant resolution.

**Operations**
- Scheduled jobs are idempotent.
- Imports are atomic and reversible.
- Webhooks reject forged signatures and tolerate replays.

**Accessibility**
- Automated checks on every page in CI.

**Playwright additions**

### Workflow 9
Enter a week of time, invoice it, confirm the entries are locked and cannot be billed again.

### Workflow 10
Record an expense paid personally, a dividend credited to the shareholder loan, and confirm the shareholder loan statement.

### Workflow 11
Complete a GST/HST period, mark it filed, confirm the period is locked and a back-dated expense is refused.

### Workflow 12
Invite an Accountant, post an adjusting entry, generate the year-end package.

---

# PART 27 — ACCEPTANCE CRITERIA

Do not declare NorthLedger complete merely because it builds.

## Functional

- Registration works.
- Authentication works.
- Workspaces can be created.
- Corporations can be created.
- Multiple corporations are supported.
- Users can switch workspaces.
- Clients can be created.
- Contracts can be created.
- Invoices can be generated.
- Payments can be recorded.
- Income is not double counted.
- Expenses can be recorded.
- Receipts can be securely uploaded.
- Categories can be customized.
- Mileage can be recorded.
- Salary and dividends remain separate.
- GST/HST summaries work within supported assumptions.
- Reports are based on real data.
- CSV/PDF exports work.
- Team invitations work.
- Permissions are enforced.

## Security

- RLS active.
- Cross-tenant tests pass.
- Roles enforced.
- Storage protected.
- No exposed service-role secrets.
- Audit logs function.
- Destructive actions require safeguards.

## Quality

- TypeScript passes.
- Lint passes.
- Build passes.
- Unit tests pass.
- Database tests pass.
- Critical E2E tests pass.
- Mobile layouts work.
- Forms validate correctly.
- Loading states exist.
- Empty states exist.
- Error handling exists.
- No important buttons are decorative only.

## Commercial readiness

- Distinctive branding.
- Professional marketing website.
- Functional authenticated experience.
- Clear architecture.
- Subscription model documented.
- Privacy and terms foundations.
- Deployment instructions.
- Known limitations documented.

## Added in v2 — Additional acceptance criteria

**Financial integrity**
- The trial balance sums to zero and the balance sheet balances for every test corporation.
- Every figure on the dashboard and in every report can be traced to journal entries and source documents.
- Locked periods cannot be changed by any role through any path.
- The shareholder loan balance is correct after owner-paid expenses, personal use, dividends credited and repayments.

**Mobile readiness**
- Every user-facing capability is available through `/api/v1`.
- `packages/domain` and `packages/validation` run without any web dependency.
- The API-only journey passes.

**Commercial readiness**
- Entitlements are enforced on the server.
- A lapsed subscription leaves read-only access and export.
- Legal pages are either lawyer-reviewed or visibly marked as drafts.
- A CPA review checklist exists and lists the verification status of every accounting treatment and tax calculation.

**Honesty**
- Every estimate in the product is labelled as an estimate with its rule version.
- `STATUS.md` matches reality.

---

# PART 28 — DEPLOYMENT

Prepare for Vercel and Supabase.

Use separate environments for:

- Local development.
- Staging.
- Production.

Create `.env.example`.

Never commit production credentials.

Evaluate required variables such as:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_APP_URL=
RESEND_API_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

Use current supported Supabase key formats and keep privileged keys server-only.

Before deploying:

1. Apply and verify migrations.
2. Verify RLS.
3. Verify storage policies.
4. Verify environment variables.
5. Configure authentication URLs.
6. Run security tests.
7. Run builds.
8. Run automated workflows.
9. Verify file uploads.
10. Test registration.
11. Test financial workflows.
12. Test tenant isolation.
13. Verify error monitoring.

Never disable security to make deployment succeed.

---

# PART 29 — PROJECT DOCUMENTATION

Maintain:

`README.md`

`docs/architecture/ARCHITECTURE.md`

`docs/architecture/DECISIONS.md`

`docs/database/SCHEMA.md`

`docs/security/TENANT-ISOLATION.md`

`docs/security/RLS-POLICIES.md`

`docs/financial-model/ACCOUNTING-MODEL.md`

`docs/tax-rules/CRA-REFERENCES.md`

`docs/deployment/DEPLOYMENT.md`

`docs/implementation/ROADMAP.md`

Keep documentation updated.

Record important architectural decisions and why they were selected.

Maintain a project checklist.

Do not mark functionality complete until it has been implemented and tested.

---

# PART 32 — FINAL PRODUCT QUALITY STANDARD

Imagine a Canadian incorporated contractor logging into NorthLedger on Monday morning.

They should immediately understand:

- What their corporation earned.
- How much money actually arrived.
- Which clients owe them money.
- What their business spent.
- What they paid themselves.
- How much was distributed as dividends.
- What their GST/HST position looks like.
- Which records are incomplete.
- Which obligations are approaching.

They should be able to upload a receipt in seconds.

They should be able to generate an invoice without struggling through a complicated accounting interface.

They should be able to review their business performance without relying on disconnected spreadsheets.

Their bookkeeper should be able to collaborate securely.

Their accountant should receive a clean and organized year-end package.

The experience should feel calm, premium, intelligent, and dependable.

## Definition of success

NorthLedger must become:

- A distinctive software brand.
- A premium web application.
- A secure multi-tenant SaaS.
- A useful financial management platform.
- A reliable business recordkeeping system.
- An accountant-friendly reporting solution.
- A subscription-ready commercial product.
- A strong foundation for future iOS and Android applications.

I want to be able to demonstrate this product to prospective customers and eventually charge incorporated contractors and small businesses to use it.

The architecture must support growth from one contractor to thousands of customers without fundamental redesign.

**Do not confuse visual quality with product quality. We need both.**

**Do not confuse a working interface with a working financial system.**

**Do not confuse a financial estimate with authoritative tax advice.**

**Do not sacrifice tenant security for faster development.**

Fable must challenge the architecture before implementation. Sonnet must build the application. Haiku must handle only lightweight delegated work.

---

# PART 33 — SHAREHOLDER LOAN AND EQUITY (Added in v2)

For an owner-run corporation, the shareholder loan account is where the owner's money and the corporation's money meet. Almost every incorporated contractor uses it every month, usually without knowing its name. A product for this customer that lacks it cannot produce correct books.

## 33.1 What moves the shareholder loan

Increases what the corporation owes the shareholder:
- A business expense paid personally by the shareholder.
- Money lent or contributed to the corporation.
- A per-kilometre allowance for business use of a personal vehicle that is credited rather than paid.
- A dividend or net salary credited rather than paid out.

Decreases it (or increases what the shareholder owes the corporation):
- A personal purchase paid with corporate funds.
- Cash drawn from the corporation that is not salary, a dividend or a reimbursement.
- Repayment of amounts previously owed to the shareholder.

## 33.2 Requirements

- One ledger account per shareholder, with a statement showing opening balance, every movement with its source document, and closing balance.
- Quick actions phrased the way an owner thinks: "I paid for this personally", "This was personal", "I took money out", "I put money in".
- A withdrawal from the corporate bank account must be classified: salary, dividend, reimbursement or shareholder loan. There is no unclassified "owner draw".
- When the shareholder owes the corporation, show a calm, clear indicator and an advisory to review with an accountant. Do not calculate tax consequences.
- The balance at fiscal year-end is included in the year-end package and the year-end checklist.
- The opening balance is captured at onboarding or entered later by the Accountant role.

## 33.3 Equity

- Share capital, retained earnings and dividends declared are distinct equity accounts.
- Closing a fiscal year rolls net income into retained earnings by a system-generated, reviewable entry.
- NorthLedger records equity balances. It is not a corporate minute book or share register.

---

# PART 34 — BANK AND CREDIT CARD ACCOUNTS (Added in v2)

## 34.1 Accounts as records

- Each corporate bank account and credit card is a record linked to a ledger account.
- Store a display name, type, institution, currency and the last four digits only. Never store full account or card numbers or online banking credentials.
- Every payment received and every expense paid names the account it moved through, or names a person who paid personally.

## 34.2 Book balances

- The balance of each account per the books is always available and shown on the dashboard.
- Transfers between accounts and credit card payments are recorded as transfers, never as income or expense.

## 34.3 Reconciliation foundation

Full bank imports and transaction matching are a later phase. The MVP must not make them hard to add:

- The `bank_transactions` table and its relationship to payments and expenses are designed in Phase 0.
- A simple manual reconciliation is in scope for the MVP: enter the statement closing balance for a month, tick off the transactions that appear, see the difference.
- Automated bank connections are a Stage 3 feature (Part 4) and require a careful vendor and security review.

---

# PART 35 — PERIOD LOCKING AND YEAR-END CLOSE (Added in v2)

## 35.1 Locking

- Fiscal periods are open or locked.
- Locked means no posting, editing, voiding or deleting of anything dated in that period, by any role, through any path. Enforce this in the database.
- A period locks automatically when its GST/HST return is recorded as filed, and can be locked manually by an Owner or Accountant.
- Unlocking requires a reason, is restricted to Owner and Accountant, and is audited.
- Corrections to a locked period are made as adjustments in the next open period.

## 35.2 Year-end checklist

A guided checklist for the fiscal year:

- Bank accounts reconciled.
- Invoices unpaid at year-end reviewed.
- Expenses missing receipts.
- Items flagged "accountant review required".
- Capital purchases reviewed.
- Prepaid expenses flagged.
- Shareholder loan balance reviewed.
- GST/HST periods filed.
- Payroll remittances up to date.
- Dividends have resolutions attached.
- Open foreign-currency balances listed.

## 35.3 Close

- Generating the year-end package does not lock the year. Locking is a separate, deliberate step, normally taken after the accountant confirms.
- Closing the year posts the retained earnings roll-forward and locks all periods in the year.
- Accountant adjustments received after the package is sent are posted by the Accountant role as adjusting entries dated in the year, before it is locked.

---

# PART 36 — PLATFORM OPERATIONS (Added in v2)

The parts of a commercial SaaS that customers never see and that the business cannot run without.

## 36.1 Scheduled jobs

- A scheduler runs recurring invoice drafts, reminders, period generation and clean-up.
- Every job is idempotent, records a run log, and can be re-run safely.
- Failures alert the operator. They do not fail silently.

## 36.2 Data import

- CSV import for clients, suppliers, expenses and invoices, with column mapping, a validation preview and explicit confirmation.
- Each import is one batch that can be reviewed and reversed.
- Imported financial records post to the ledger through the same posting service as manual entry.
- Provide downloadable templates. Do not promise compatibility with a specific competitor's export until it has been tested.

## 36.3 Internal administration

- A platform admin area separate from the customer application and from tenant roles.
- Shows tenants, subscription state, job runs, errors and feature flags.
- Staff cannot see tenant financial data by default.
- Support access requires a time-limited grant tied to a named staff member and workspace, is audited, and is visible to the workspace owner.

## 36.4 Observability

- Error monitoring on web, API and jobs.
- Structured logs without financial figures, personal data or secrets.
- Uptime and failed-job alerts.

## 36.5 Environments and CI

- Local, staging and production are separate, with separate databases and keys.
- CI runs on every push. Migrations are applied to staging before production.
- Preview deployments never point at production data.

## 36.6 Customer support basics

- An in-app way to contact support and report a problem.
- A public status and help page can follow launch.
- Documented procedures for export, correction and deletion requests.

---

# PART 37 — MOBILE APPS: iOS AND ANDROID (Added in v2)

The web app ships first. Native apps for iPhone and Android follow as a planned phase. The architecture must make them inexpensive.

## 37.1 Architectural commitments made now

- **One API for everything.** Every capability is available through the versioned API with token authentication. No business logic lives only in web-specific code.
- **Shared packages.** Domain logic, validation schemas, the typed API client and design tokens live in `packages/` and are used unchanged by the mobile app.
- **Sync-friendly endpoints.** List endpoints support pagination and "changed since". Create endpoints accept idempotency keys so an offline queue can retry safely.
- **Uploads that work from a phone.** Receipts upload through a signed flow usable from a native client.
- **Authentication that the stores accept.** Email, Google and Sign in with Apple, with secure token storage on the device.
- **Push-ready notifications.** Reminders are generated server-side and delivered through a channel abstraction: in-app, email, and later push.

## 37.2 What the mobile app is for

The phone is better than the desktop at four things. Version one of the app is built around them:

1. **Capturing a receipt** the moment it is handed over.
2. **Recording a trip** with GPS instead of an odometer and memory.
3. **Logging time** at the end of the day.
4. **Glancing at the numbers** and being reminded what is due.

Reports, payroll, GST/HST filing and settings stay on the web in version one.

## 37.3 Requirements

- Built with React Native and Expo in `apps/mobile`.
- Offline queue for expenses, receipts, trips and time entries. Conflicts are shown to the user.
- GPS mileage with explicit start and stop, minimal location permissions, a plain-language explanation of why location is needed, and no location data kept beyond the trip record.
- Biometric unlock and encrypted local storage, wiped on sign-out.
- In-app account deletion entry point.
- Accessibility with platform screen readers and large text.

## 37.4 Store and billing rules

- Verify the current Apple App Store and Google Play requirements before building: billing for digital subscriptions, what the app may say or link to about web purchase, sign-in requirements, account deletion, privacy and data-safety disclosures, and any testing requirements for new developer accounts.
- Record the sources and dates in `docs/mobile/STORE-POLICIES.md`.
- Default plan: subscriptions are purchased on the web and the app is a sign-in companion. Change this only after the rules are verified and the owner decides.

## 37.5 PWA first

Before the native apps exist, the installable web app covers mobile use. It must do receipt capture from the camera well. See Phase 8.

---

# PART 38 — VALIDATION AND GO-TO-MARKET (Added in v2)

Building everything in this document is months of work. The largest risk is not technical. It is building a complete product that too few people will pay for.

## 38.1 Know the alternatives

Incorporated contractors already use general small-business accounting tools, invoicing tools, spreadsheets, or simply hand a box of receipts to an accountant. NorthLedger does not win by having more features than those tools. It wins by being built for one customer:

- It understands salary versus dividends.
- It handles the shareholder loan in plain language.
- It knows about the Quick Method, place of supply and the personal services business question.
- It produces the package an accountant actually wants at year-end.
- It is calm and quick instead of being accounting software.

Marketing copy must describe NorthLedger on its own terms. No claims about named competitors that have not been verified.

## 38.2 Validate while building

Alongside Phases 1 to 4:

- Show a clickable version to 5 to 10 incorporated contractors and at least two accountants or bookkeepers who serve them.
- Ask what they use today, what they pay, what they hate about year-end, and what would make them switch.
- Test willingness to pay with real price points before building plan tiers.
- Adjust the MVP cut line from what is learned. Record changes in `DECISIONS.md`.

## 38.3 The accountant channel

- Accountants and bookkeepers get free seats and a multi-client view.
- The year-end package is the product's best advertisement. It must be excellent.
- An accountant who likes the package will recommend the product to other clients.

## 38.4 Before charging anyone

- A lawyer has reviewed the Terms of Service, Privacy Policy and disclaimers.
- A CPA has reviewed the chart of accounts, posting rules, GST/HST logic and year-end package.
- The owner has considered business insurance appropriate to a financial software product.
- A restore from backup has actually been performed.
- A closed beta with real users has run without a data-integrity incident.

## 38.5 Measure

From the first beta user, track: activation (first invoice or first receipt within the first session), weekly active corporations, trial-to-paid conversion, churn, and support requests by cause. No financial figures or personal data in analytics events.
