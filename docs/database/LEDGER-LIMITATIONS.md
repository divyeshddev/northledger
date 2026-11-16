# NorthLedger — Ledger limitations (Phase 2b)

Known limits of the ledger as built. Each one is either a deliberate scope cut, an unverified assumption, or a bypass that exists outside the model. None is hidden elsewhere. Evidence for what *is* proven is in `STATUS.md` and the test files named in `docs/security/RLS-POLICIES.md` §7.

## Bypasses that exist outside the model

1. **The maintenance role `postgres` can defeat every ledger trigger.** Probed on the local stack: `postgres` can `SET session_replication_role = replica` (all triggers and foreign keys off), `ALTER TABLE … DISABLE TRIGGER`, and `SET ROLE nl_workflow`. Nothing in the application runs as `postgres`, no API role can reach it (tested: `authenticator`, `anon`, `authenticated`, `service_role` are not members of `postgres`, `nl_workflow` or `nl_definer`), but **anyone holding the database owner credentials can rewrite the ledger**. Controls that exist: a catalog test fails the build if any ledger trigger is disabled (detective, at CI time only). Controls that do not exist yet: a runtime integrity check, a hash chain over entries, or an event trigger recording DDL (Phase 10 hardening; on hosted Supabase the owner credentials are the project owner's).
2. **The benchmark script loads rows with triggers off** (same capability) and refuses to run unless explicitly confirmed and the database holds no non-benchmark ledger rows.
3. **"Lines only in the creating transaction"** compares a transaction id stored on the entry (`xid8`). It holds inside one cluster; a logical restore (dump and load) resets the transaction counter, after which the check is meaningless for restored rows (they are never appended to, because nothing can append to a restored entry for any other reason either: no role has UPDATE or a posting path that targets an old entry).

## Not built yet (by design: Phase 2b has no workflows)

4. **Dimension columns have no foreign keys.** `journal_lines.shareholder_id`, `gst_hst_period_id` (and later `client_id`, `contract_id`, `supplier_id`) are plain columns because the tables do not exist. The migration that creates each table must add the composite foreign key `(corporation_id, id)` and, for `gst_hst_period_id`, the rule that a tax-coded line carries a period (ACCOUNTING-MODEL §4 rule 3, Review 4 C1). Until then a tax-coded line can carry no period and any uuid is accepted as a shareholder.
5. **The registry holds one source type (`fiscal_year_closing`).** Every Phase 3+ workflow adds its `source_type` row (verifier, allowed kinds) in its own migration; the catalog test pins the registry contents so adding one is deliberate. There is **no `post_adjustment` workflow** in 2b: the free-form `manual` path exists in `post_entry` and is exercised only by the test-only example workflow, so no production route can post a free-form entry yet.
6. **No `/api/v1` route reaches the ledger workflows** and the error codes `NL010` (period locked), `NL011` (fiscal year closed), `NL012` (no fiscal period), `NL013` (entry not balanced) are not in the API error map (`apps/web`) yet. Phase 3 adds both.
7. **Only `ledger.trial_balance` exists as a view.** The other views in SCHEMA §6 (`account_balances`, `general_ledger`, `shareholder_loan_statement`, `ar_aging`, `gst_hst_position`, `profit_and_loss`, `balance_sheet`) arrive with the reports (Phase 6).
8. **Only the current and the next fiscal year are provisioned**, and nothing generates more. A date outside them is refused (`NL012`) until `workflow.generate_fiscal_year` is called; no job calls it. A scheduled job (Phase 7) or the onboarding flow (Phase 3) must.
9. **Fiscal years are calendar-month based and capped at 53 weeks (371 days).** The Income Tax Act limit on the length of a taxation year is recalled, **not verified**; 52/53-week year ends (a year defined by weeks, not by a month and day) are not supported. Both are CPA questions.
10. **Closing entry rule lives in SQL, not in `packages/domain`.** It is computed from the ledger inside the lock (it depends on state that must be read atomically) and verified by the registry verifier; ACCOUNTING-MODEL §1 principle 3 says posting rules live in TypeScript. Recorded as D-69; to be mirrored by a domain builder and a golden test when the year-end screens are built.
11. **GIFI codes are empty** (they stay so until each is verified against the CRA list, Phase 4). Expense category accounts and per-record accounts (`bank:<id>`, `card:<id>`, `shareholder_loan:<id>`) do not exist until their records do. Account codes 6150 (vehicle allowance) and 6860 (loan interest) were chosen here; the model gave no code.

## Behaviour to confirm with the owner

12. **Months stay locked after a reopen**; a month of a closed year cannot be unlocked directly (reopen the year first); years close in order; **the latest closed year reopens by default, an earlier one only with the explicit `p_allow_earlier_year` flag** (owner decision at the 2b gate). Owner-confirmed.
13. **Owner and Admin (not Accountant) can generate fiscal years**, with any end date that is a legal year length and contiguous with an existing year.
14. **Creating a corporation fails if ledger provisioning fails** (the trigger is in the same transaction).
15. **`report.read` exposes raw lines**, including payroll and shareholder-loan lines, to every holder (Owner, Admin, Bookkeeper, Accountant). Viewers read only the chart, years and periods (`report.read_limited`). A finer split (for example Bookkeeper without payroll lines) is a Phase 4 decision.
16. **`authenticated` has USAGE on schema `ledger`** (SCHEMA §1.1 said owner only): policies and `security_invoker` views need it. The schema is still not exposed through the Data API (`[api] schemas` is `public, workflow`; asserted over HTTP).
17. **The payload hash is order-sensitive**: a retry with the same lines in a different order is a different payload (409-style conflict), because line numbers are part of the posted entry.
18. **`gst_hst_period_id` is left free on reversals** (a late reversal is reported in the next open GST/HST period); every other dimension must mirror.

## Performance and scale

19. **EXPLAIN evidence covers 2.4 million lines and one Owner of 60 corporations** (`docs/architecture/LEDGER-EXPLAIN.md`), not 10^8 rows, not hash partitioning (the Phase 2/4 spike on deferred constraint triggers over a partitioned table is still open), and not an accountant in hundreds of workspaces. The per-statement cost of the policy helper is measured at 60 corporations only.
20. **Hosted-Supabase behaviour is unverified** (function ownership by `nl_workflow`, `SET true` role grants, exposed schemas); it needs the staging project (stop gate 4).

## Added in Phase 3

21. **`journal_lines.shareholder_id` now has its composite foreign key** to `public.shareholders` (the first dimension closed). `gst_hst_period_id` has none yet; there are no client, contract or supplier dimension columns on lines.
22. **Per-record ledger accounts are still not created** (item 11): bank accounts and shareholders exist as records without a ledger account. The Phase 4 posting workflows must create `bank:<id>` / `shareholder_loan:<id>` in the same transaction as the first posting that needs them (D-81).
23. **The opening-balance draft is not posted** and nothing in Phase 3 reaches a ledger workflow. The only ledger errors an API route can return are NL010 to NL012 from the opening-balance date guard (mapped to 409).
24. **The period guard is registry-driven** (`ref.table_classes.posting_date_column`); `time_entries` is deliberately outside it (D-79).
25. **GST/HST reporting periods** are derived from the corporation's yearly year end (D-77); stored fiscal years that were changed or shortened are not consulted, and a year end on the 29th to 31st that is not a month end is only approximately supported for quarters.


## Added in Phase 4

26. **Opening receivables have no invoices.** `post_opening_balances` debits `ar` for the stated amount; the invoice sub-ledger cannot reproduce it, so A/R (ledger) exceeds the sum of open invoice balances by exactly the opening receivable until it is cleared by an adjustment. Aging by invoice for opening receivables is not possible.
27. **The verifiers re-check control totals, not every line**: the TypeScript builders (D-85) decide the lines; a wrong builder that still satisfies the control totals (for example swapping two revenue accounts) would post. The golden tests and the end-to-end API tests are the defence.
28. **`gst_hst_period_id` stays null** on every journal line: no GST/HST period table exists, so the filing-period attribution rules of ACCOUNTING-MODEL §4 rule 3 are not implemented. The GST/HST report and filing (Phase 6) must backfill it or group by date.
29. **Rates, meal limits, mileage rates and GIFI codes are `model_extracted`** (D-90): read from canada.ca through a summarising tool, never confirmed by a person; rates exist only from 2024-01-01 (Nova Scotia from 2016-10-01), so an invoice dated earlier cannot charge tax. `is_non_resident` on a client is ignored: the place of supply is the client's province.
30. **Only Canadian-dollar accounts post.** Foreign-currency documents, realized FX and revaluation are not built.
31. **No refund, payment void, write-off or generic reversal of an adjustment** exists; the correction is a credit note, a new adjustment or a void (void is refused once money or a credit is against the document).
32. **Account-code ranges are finite** (90 bank accounts, 30 cards, 90 shareholders per corporation); the next account fails with a plain message.
33. **Hosted Supabase is still unverified** for the new function ownership and grants (stop gate 4; D-82 applies).

## Added in Phase 5

30. **`gst_hst_period_id` is now stamped** (item 28 is resolved): a trigger on `ledger.journal_lines` (the only writer of the column) with a composite foreign key to `gst_hst_periods`. Lines posted before the migration are unstamped and fall back to the period that contains their date. The trigger creates period rows as a side effect of a posting (an unregistered corporation gets none).
31. **A filed period cannot be amended** (D-108): a correction goes in the next open period and is counted on that worksheet as a late correction. There is no amended-return workflow. The recorded net tax is what NorthLedger posted; if the filed return differs, the difference is an adjusting entry by an accountant.
32. **Quick Method R is entered, not recomputed in SQL** (D-109): the verifier checks identities against the stored remittance, not the rates.
33. **The payroll entry date is the payment date**, not the end of the pay period: wages earned in one fiscal year and paid in the next fall in the next one. A CPA question.
34. **Payroll and dividend reversals** reverse whole entries; there is no partial reversal and no amended run.
35. **Nothing here has run against a hosted Supabase project** (stop gate 4): the new `nl_workflow` ownership of functions, `private.read_gate` owned by `nl_definer`, and the trigger on a ledger table rely on the same role setup as D-82.
36. **The year-end checklist cannot see** bank reconciliation, prepaid expenses, open foreign-currency balances (not built); it counts uncreated GST/HST periods by walking the registration bounds day by day for the year.
37. **An opening GST/HST payable or receivable has no exit** other than a payment of kind `prior_balance` (payable) or a refund return (receivable): filings exclude opening entries.
38. **Reversing a payroll run after its remittance** leaves the CRA payroll accounts overpaid (a debit). The reverse dialog says so; nothing else flags it.

