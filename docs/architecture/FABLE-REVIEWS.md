# NorthLedger — Fable 5.2 Reviews

**Mechanism (Step 1 evidence).** Reviews are obtained by calling the `advisor` tool. It takes no parameters and forwards the whole session transcript to the advisor model. The model is set by `advisorModel: "claude-fable-5-2"` in `.claude/settings.json`. The advisor answered the Step 1 test call (reply quoted in Review 0 below). **The identity of the responding model comes from that configuration; it was not independently proven by anything in the response.** Per the advisor's own note: it only sees what is in the transcript, so every document under review was written into the transcript before each call.

Reviews below are reproduced **exactly as returned** (verbatim). Resolutions are added in separate tables after each review. Nothing here is padded or invented.

---

## Review 0 — Step 1 test call and planning advice (verbatim)

> **Advisor responding. This reply is your Step 1 test evidence.** Report the mechanism exactly: the `advisor` tool, routed by `advisorModel: claude-fable-5-2` in `.claude/settings.json`, takes no parameters and forwards the transcript. State that the model identity comes from that config, not from independent proof.
>
> That mechanism has one consequence you must design around: **I only see what is in the transcript.**
>
> 1. **Make the proposal visible to the review.** Write the Step 3 proposal with `Write` so its full text is in the conversation. Write it straight into the Step 6 file layout, marked DRAFT, so reconciliation is an edit pass and not a rewrite.
> 2. **Guard against context summarization.** The spec plus a full proposal is large. If the context is compacted before Step 4, I would review a summary. Call me right after writing, and consider two review calls (schema, tenancy and RLS; then ledger, tax and the rest). Before each call, say in visible text which of the 20 questions and which files it covers.
> 3. **Record the review faithfully.** `FABLE-REVIEWS.md` must contain what I actually returned, with nothing padded or invented. Second looks on rejected findings (Step 5) and the completion check each need their own call.
>
> **Step 1 gaps to close before reporting**
> - Read `search.md` and `grep.md`; you have only read `docs.md`.
> - Report that this is not a git repository. CLAUDE.md expects a branch per phase, so raise it with the owner and do not init or commit unasked.
> - Use the Supabase and Vercel MCP tools for docs search only. Creating a project is stop gate 4, and the Supabase server's suggestion to `npx skills add` conflicts with the no-install rule.
>
> **Step 2**
> - Take no version, region name, key format, rate, GIFI code or CRA URL from memory. Today is past your knowledge cutoff.
> - The `docs` agent is allowed because the prompt names it, but spot-check that the URLs it returns resolve and say what it claims.
> - Mark anything you could not fetch as unverified, and keep that feature recordkeeping-only.
>
> **Step 3: start from the tightest constraints**
> - **Tenancy keys.** Every parent needs a unique `(corporation_id, id)` for the composite foreign keys. The RLS helper must work at corporation level (`corporation_members`), take effect immediately when a member is removed, and have index support.
> - **Posting path.** Allow one path only, with no direct writes to journal tables. Specify how balance, idempotency and the period-lock check are enforced in the database, including under concurrent requests.
> - **Locking conflict in Part 35.** A period locks when its GST/HST return is filed, yet accountants post adjustments dated in the year before close. Resolve this explicitly (separate lock scopes, or an adjustment period). It changes the schema, so decide with reasons or put it in `OPEN-QUESTIONS.md`.
> - **Posting rules that vary by setting.** Cover Quick Method versus regular (unrecoverable tax, and the remittance difference as income), paid-by type, dividend settlement method, and foreign-exchange settlement.
> - **Reporting basis.** Show how cash-basis reports derive from a single accrual ledger without a second set of sums.
> - **API.** Send money as decimal strings. Include idempotency keys and "changed since" from the first version.
>
> **End of phase**
> - No section 9 commands exist yet; say so in `STATUS.md`.
> - Write all the deliverables, call me once more, give the one-page hand-off, then stop.

**What I did with Review 0:** all items adopted (see ARCHITECTURE.md, STATUS.md, OPEN-QUESTIONS.md). Sources spot-checked: all 22 CRA URLs returned HTTP 200 (curl, 2026-11-13); contents were summarised by the lookup agent's fetch tool, so figures are labelled "model-extracted, re-verify against live page/PDF" in `CRA-REFERENCES.md`.

---

## Review 1 of 2 — architecture, schema, RLS, tenant isolation (verbatim)

Scope given to the reviewer in the transcript: files `docs/architecture/ARCHITECTURE.md`, `docs/database/SCHEMA.md`, `docs/security/RLS-POLICIES.md`, `docs/security/TENANT-ISOLATION.md`; Phase 0 questions Q1, Q2, Q3, Q4, Q5, Q14, Q15, Q16, Q18, Q19; areas of doubt: flattened `corporation_members`, partitioning the ledger from the first migration, TypeScript posting rules with the service key, `(admin)` route group vs separate deployable, composite FKs on partitioned tables.

> **Fable review 1 of 2: architecture, schema, RLS, tenant isolation.** One Critical, eight High. Items marked *verify* come from my recall: check the Postgres and Supabase docs now, and make anything still open a named Phase 2 spike.
>
> ## Critical
>
> **C1. The Data API bypasses every workflow.** The publishable key ships in web and mobile, so any member can call `/rest/v1` with their own JWT. Your template lets `invoice.write` insert or update a row straight to `sent`: no number, no journal entry. The same holds for a `recorded` payment, a `posted` expense and a `filed` GST period (no lock).
> - Add `status = 'draft'` and a null number to `WITH CHECK` on insert and update for every financial source table.
> - Add a transition trigger that rejects status changes made outside a workflow function.
> - Put lapsed-subscription and suspended-workspace read-only inside the helper, not only the API.
> - Add a pgTAP test per document table: `authenticated` cannot produce a non-draft row without a journal entry.
>
> ## High
>
> **H1. Two actor models.** Membership functions use `auth.uid()`; posting runs under the secret key, where `auth.uid()` is null, so `created_by` and audit triggers record no actor.
> - Functions that take an actor parameter are executable by `service_role` only; functions executable by `authenticated` never take one.
> - Workflow functions set a transaction-local actor, and financial-table triggers fail without it. Add a catalog test.
>
> **H2. Schema exposure contradicts itself.** `ledger` is not exposed, yet the poster calls `ledger.post_entry` over the Data API. `app`, `ops`, `support` and `report` are used but never declared.
> - Add one table listing each schema: exposed or not, USAGE, EXECUTE.
> - Revoke default EXECUTE from PUBLIC in every schema.
>
> **H3. FORCE RLS versus definer functions.** With FORCE, the owner is subject to policies, and your helpers, membership sync, poster and audit writer all run as owner. *Verify* which role owns functions on Supabase and whether it has BYPASSRLS; design the owner role explicitly and test it.
>
> **H4. The policy predicate will not drive an index.** *Verify with EXPLAIN:* I expect `IN (SELECT setof)` in a policy to be a hashed filter, not an index condition, with no partition pruning.
> - Have the helper return `uuid[]` and write the policy as `= any((select …))`.
> - Require an explicit `corporation_id = <resolved>` on every API query, enforced by a test.
>
> **H5. Workspace-scoped rows leak across corporations.** Audit read is "own workspace", so an Admin or Accountant scoped to Corporation 1 reads before/after values for Corporation 2. Check notifications, import batches, invitations and `workspace_people` too.
> - Rows with a `corporation_id` use the corporation helper; null-corporation rows go to all-scope owner or admin only.
> - Add `private.workspaces_with(capability)` over `workspace_members`. A new workspace has no corporations, so workspace capabilities cannot come from `corporation_members`.
>
> **H6. No `fiscal_years` table.** Month and day cannot represent a short first year or a changed year-end, and year-end close has nowhere to hold status or the closing entry. Add it (start, end, status, closing entry, no overlap) and reference it from periods.
>
> **H7. `shareholders` mixes identity with dated holdings.** A percentage change creates a new row, a new loan account and a split statement. Split into `shareholders` (person, one ledger account) and `shareholdings` (class, percentage, dates).
>
> **H8. Offline idempotency is not durable.** Keys purge at 48 hours and are unique on `(user_id, key)` without the corporation.
> - Use client-generated ids or a unique `client_request_id` on expenses, documents, mileage and time entries.
> - Include corporation and route in the idempotency key.
>
> ## Medium
>
> - **M1. Defer partitioning.** Posted rows never change, so a later copy-and-swap is cheap.
>   - Keep keys partition-ready now: PK `(corporation_id, id)` and `UNIQUE (corporation_id, reverses_entry_id)`. The draft's id-only versions would fail on a partitioned table.
>   - Composite FKs hold when the key includes the partition key.
>   - *Verify* deferrable constraint triggers on partitioned tables before adopting.
> - **M2. Facts stored twice.** Role is both "effective" `role` and `role_override`; owner is both `owner_user_id` and a member row. Keep one of each.
> - **M3. `storage_path` is client-writable.** Generate it in the database, make it immutable, and CHECK its prefix against the row's ids.
> - **M4. `updated_since` gaps.** It misses late commits, derived status changes (paid, overdue) and link-row deletes. Use a per-corporation change sequence, and bump the invoice on allocation.
> - **M5. No CSRF defence.** Cookie-authenticated mutations need an Origin check in the wrapper.
> - **M6. Missing tables.** Async exports, feature flags, email consent, privacy requests, rate-limit store.
> - **M7. Audit partitions.** A missing month partition blocks every financial write. Add a default partition and a creation job.
> - **M8. Admin area.** The `(admin)` route group is acceptable for MVP because it has no schema impact.
>   - Staff cannot be workspace members; platform functions check aal2 and the staff row internally.
>   - Owner approval of every grant deadlocks when the owner is locked out: make it an open question.
> - **M9. Scheduler fan-out.** One `pg_net` call cannot cover thousands of corporations. Enqueue per-corporation items and process bounded batches.
> - **M10. Moving a corporation between workspaces.** It is a mass update under this design. Ask the owner whether it is in scope.
> - **M11. Storage backup.** *Verify* whether Supabase backups cover Storage objects. I believe they do not.
>
> ## Low
>
> - **L1.** Rename the `sent` status to `issued`.
> - **L2.** Replace `tax_rate_basis_json` with a rule-version FK.
> - **L3.** *Verify* pgsodium's status. The business number prints on invoices, so access control may be enough.
>
> ## Your questions
>
> - **Flattened `corporation_members`:** keep it, with M2 and H5.
> - **TypeScript posting rules with the secret key:** keep them; it stops a bookkeeper composing arbitrary entries. H1 and H2 are the conditions, plus one RPC per workflow.
> - **Q1:** sound once C1 and H1–H3 are fixed; provisional until I see the ledger document.
> - **Q2:** hierarchy is right, subject to H5.
> - **Q3:** C1, H5, M3. **Q4:** H3, H4, M1. **Q5:** H6, H7, M2. **Q14:** H8, M4, M5.
> - **Q15:** stack is current. **Q16:** H4, M7, M9. **Q18:** C1, H1, H6–H8, M10. **Q19:** M6, M11.
>
> ## Next
>
> Revise the four drafts for C1 and H1–H8 before writing `ACCOUNTING-MODEL.md`; H1, H2, H6 and H7 shape it. Record this review verbatim in `FABLE-REVIEWS.md`.

### Resolutions to Review 1

Accepted unless stated. "Where" = document changed.

| ID | Severity | Resolution | Where |
|---|---|---|---|
| C1 | Critical | **Accepted.** Draft-only `WITH CHECK` (status draft, null number), transition-guard trigger, workspace suspension/lapse inside the RLS helper, per-table pgTAP. Review 2 H2 showed this was incomplete for tables with no draft state; completed by the draftable/workflow-only classification. | RLS-POLICIES §1.3–1.4; ACCOUNTING-MODEL §5; DECISIONS D-11, D-29 |
| H1 | High | **Accepted.** Actor-parameter functions live in `workflow`, executable by `service_role` only; `authenticated` functions never take an actor; transaction-local actor; catalog test. | ACCOUNTING-MODEL §5; RLS-POLICIES §2 |
| H2 | High | **Accepted.** Schema exposure table; default EXECUTE revoked in every schema; `workflow` schema is the only exposed home of service-called RPCs. Exposed-schema config key unverified → Phase 2 spike + CI check. | SCHEMA §1.1 |
| H3 | High | **Accepted, with a correction to my draft.** Verified from docs: owners and BYPASSRLS roles bypass RLS even with FORCE; on Supabase the owner is `postgres`, which per Supabase has `bypassrls` (paraphrase; wording to be re-read). FORCE is hygiene only; definer functions authorize explicitly; dedicated non-bypass owner role is a Phase 2 spike. | RLS-POLICIES §1.7; SCHEMA §1; D-13 |
| H4 | High | **Accepted.** Helper returns `uuid[]`, policies `= any((select …))`, explicit `corporation_id` predicate in every API query, enforced by a test. EXPLAIN evidence **not produced** (no database in Phase 0): named Phase 2 exit criterion. | RLS-POLICIES §1.3, §1.10 |
| H5 | High | **Accepted.** Corporation-scoped rows use the corporation helper; null-corporation rows only for all-scope Owner/Admin via `workspaces_with`; applied to audit, notifications, import batches, invitations, exports, `workspace_people`. | SCHEMA §3, §7 |
| H6 | High | **Accepted.** `fiscal_years` table; periods reference it; supports short first year and year-end change. | SCHEMA §6; ACCOUNTING-MODEL §4; D-8 |
| H7 | High | **Accepted.** `shareholders` + `shareholdings`; one loan account per person. | SCHEMA §5; D-9 |
| H8 | High | **Accepted.** `client_request_id` unique per creatable table; idempotency store keyed by user+corporation+route, 30 days. | SCHEMA §1, §7; D-21 |
| M1 | Medium | **Accepted.** No partitioning in migration 1; partition-ready keys. Verified in PG 18 docs: unique/PK must include the partition key. Constraint triggers and FKs on partitioned tables remain unverified (docs silent) → Phase 2/4 spike before any partitioning. | SCHEMA §1, §8; D-12 |
| M2 | Medium | **Accepted.** One role column; no `owner_user_id`. | SCHEMA §3 |
| M3 | Medium | **Accepted.** DB-generated immutable `storage_path` with CHECK. | SCHEMA §5 documents |
| M4 | Medium | **Accepted.** Per-corporation `change_seq`, parent bumps, change log for tombstones. | SCHEMA §1 |
| M5 | Medium | **Accepted.** Origin check for cookie-authenticated mutations. | TENANT-ISOLATION §2 |
| M6 | Medium | **Accepted.** Tables added (exports, flags, consents, privacy requests, rate limits). | SCHEMA §7 |
| M7 | Medium | **Accepted.** Default partition + creation job for audit logs. | SCHEMA §7 |
| M8 | Medium | **Accepted.** `(admin)` route group kept; staff separate; break-glass owner question raised. | TENANT-ISOLATION §3; OPEN-QUESTIONS Q11; D-18 |
| M9 | Medium | **Accepted.** Per-corporation job queue, bounded batches (`SKIP LOCKED`). | ARCHITECTURE §G; D-14 |
| M10 | Medium | **Accepted.** Corporation moves unsupported in MVP; owner question. | TENANT-ISOLATION §2; Q10; D-25 |
| M11 | Medium | **Accepted and verified.** Supabase docs state database backups do not include Storage objects; separate backup plan; owner cost question. | TENANT-ISOLATION §5; Q12; D-23 |
| L1 | Low | **Accepted.** `issued` status; `sent_at` separate. | SCHEMA §5 |
| L2 | Low | **Accepted.** `tax_rule_version_id` FK. | SCHEMA §5 |
| L3 | Low | **Accepted and verified.** Supabase docs: pgsodium "pending deprecation"; no official column-encryption guidance; access control + log scrubbing. | SCHEMA §3; D-20 |

Rejected findings: none. Therefore no second-look call was required for Review 1.

---

## Review 2 of 2 — ledger, tax boundaries, mobile, roadmap (verbatim)

Scope given to the reviewer in the transcript: `ACCOUNTING-MODEL.md`, `CALCULATION-BOUNDARIES.md`, `CRA-REFERENCES.md`, `DESIGN-SYSTEM.md`, `MOBILE-STRATEGY.md`, `ROADMAP.md`, `DECISIONS.md`, `OPEN-QUESTIONS.md` and the post-Review-1 changes; Phase 0 questions Q6–Q14, Q17–Q20 (the prompt's numbering); areas of doubt: D-7 adjustment period, R13 Quick Method posting, R6 personal share, D-22 proportional cash basis, sign-dynamic GIFI mapping, Phase 2 ledger ordering.

> **Fable review 2 of 2: ledger, tax boundaries, mobile, roadmap.** One Critical, seven High. Items marked *verify* are from my recall: confirm them with the CPA or the CRA page before coding.
>
> ## Critical
>
> **C1. Business-use percentage has two conflicting postings, and one expenses personal spending.** R6 only reduces the ITC, so the personal share of the net cost stays in expense. R7 then credits the shareholder loan with the full total. R8b does the opposite.
> - One rule: only the business share reaches expense and ITC.
> - Corporate-paid: the personal share follows a stored treatment, either "charge the named shareholder's loan" or "corporation bears the cost, possible taxable benefit, accountant review".
> - Shareholder-paid: credit the loan with the business share only.
> - Corporation-owned vehicles default to the second treatment. *Verify:* personal use there is normally a taxable benefit, not a loan charge.
>
> ## High
>
> **H1. `UNIQUE (source_type, source_id, source_event)` blocks legitimate repeats.** Examples: a second allocation of one payment, partial expense payments, re-filing after an unlock, reposted opening balances, re-closing a reopened year. Give each repeatable event its own source row and key on that row's id; drop the `[:n]` suffix.
>
> **H2. Review 1's C1 is only half closed.** Draft-only policies do not fit tables with no draft state: payments, allocations, credit-note applications, transfers, other income, remittances, instalments, reconciliations, allowance postings.
> - Classify every financial table as draftable or workflow-only; workflow-only tables get no INSERT or UPDATE for `authenticated`.
> - Have guard triggers test `current_user` against a dedicated owner role for workflow functions, not a settable flag. *Verify* in the Phase 2 spike.
>
> **H3. Free-form adjustments can post to control accounts.** That breaks A/R = aging and GST = report. Add `accounts.allow_manual_posting`, false for `ar`, `ap`, `unapplied_receipts`, the GST accounts, payroll liabilities and both dividend accounts. Require `shareholder_id` on every shareholder-loan line.
>
> **H4. The adjustment period accepts only free-form entries.** Year-end dividends credited to the loan and bonus accruals are routine. As free-form entries they bypass the dividend and payroll tables and T5 tracking. Let those workflows post into the adjustment period for Owner and Accountant.
>
> **H5. Locked-period paths remain.**
> - Verifiers check totals, not dates. Assert that the entry date equals the document's governing date; reversals must be dated in an open period.
> - `post_entry` must also check the fiscal-year status.
> - Locking is enforced only at posting. Add a period guard trigger on every dated source table, including time, mileage and drafts.
> - R2 lets a locked-period invoice be voided. Refuse it and require a credit note dated in an open period.
>
> **H6. GST/HST registration status is missing from the rules.**
> - R1 and R6 must look up registration by document date: unregistered means no tax collected, no ITC, and tax goes into cost.
> - For Quick Method, `tax_code` on revenue lines must carry jurisdiction and rate, and the 1% credit needs a fiscal-year-to-date figure. This is data model, so decide it now.
>
> **H7. The chart has no home for common withdrawals.** Add corporate income tax (instalments, payable, expense), loans payable with a user-entered principal and interest split, and accumulated amortization with its expense account. Without them users will book these as expenses.
>
> ## Medium
>
> - **M1. Closing entry.** P&L views must exclude `kind = 'closing'`, the mid-year balance sheet shows current-year earnings, and reopening a year reverses the closing entry.
> - **M2. T4 and T5 years.** They follow the calendar year of payment or credit. Derive `tax_year`; do not accept it as input. *Verify.*
> - **M3. Mileage allowance.** The 5,000 km tier is per employee per calendar year (*verify*). Flag a recipient who is not an employee.
> - **M4. Money scale.** Document amounts are 4 dp and the ledger is 2 dp. Make documents 2 dp, compute tax per group and allocate it to lines.
> - **M5. FX residue.** Partial payments leave cents in A/R. Clear them to FX on final settlement, and state the rate used for unapplied receipts and credit notes.
> - **M6. Credit notes.** Crediting `ar` whether or not the note is applied makes A/R differ from open invoices. Post unapplied credit to a customer-credit account. A rule for refunding an overpayment is also missing.
> - **M7. `reporting_basis`.** Drop the column; cash is a labelled view. *Verify* that corporations cannot report on a cash basis.
> - **M8. R15 disposal.** The gain is wrong once amortization exists. Record the disposal and leave the entry to the accountant.
> - **M9. Sign-dynamic mapping.** Apply it per account at the report date, never netted across shareholders. The same presentation rule covers bank overdrafts and net GST.
> - **M10. Phase 2 size.** Q13 changes two owner-written phase prompts, so it is the owner's call. If approved, split into 2a (isolation, then the gate) and 2b (ledger). If unanswered, keep the spec order.
> - **M11. Offline.** The queue creates drafts only, and "period locked" is an explicit conflict outcome.
> - **M12. Reproducibility.** Store `rule_code` and `rule_version` on each journal entry.
>
> ## Low
>
> - **L1.** `shareholders.is_employee` duplicates `employee_id`.
> - **L2.** Emerald means both "primary action" and "inflow". Check the serif has tabular figures.
> - **L3.** Stale text from Review 1: `role_override` in RLS-POLICIES §1.1, the `IN (select …)` shape in attack row 1, the `job_runs` line in SCHEMA §7, and the partitioning note in ACCOUNTING §5. The ERD lacks `fiscal_years` and `shareholdings`.
> - **L4.** Run the deferred balance check once per entry, not once per line.
>
> ## Your questions
>
> - **D-7:** sound with H3–H5; keep Q6 with the owner.
> - **R13:** the arithmetic balances. Income classification and timing need the CPA. See H1 and H6.
> - **R6 personal share:** C1.
> - **D-22:** cut it from the MVP. See M7.
> - **GIFI by sign:** M9.
> - **Q6:** I found no unbalanced path; duplicates are H1; back-dating is H2 and H5.
> - **Q7:** the separation is right, subject to M6.
> - **Q8:** C1, H3, H4. **Q9:** the rules are right; H4, M2. **Q10:** H6; the Quick Method gate is right.
> - **Q11:** conservative enough. **Q12:** C1, M3, M8.
> - **Q13:** your §6 list, plus the C1 treatments, R4, R5, M1 and M2.
> - **Q14:** yes, with M11.
> - **Q17:** cut cash-basis P&L, unpaid bills (R6b), the FX screens (keep the columns) and disposal postings. These are owner decisions.
> - **Q18:** C1, H1, H3, H6, H7. **Q19:** H6, H7, M6, M12.
> - **Q20:**
>   1. Accounting treatments ship without CPA validation.
>   2. The privileged posting path bypasses RLS, and every database claim is untested until Phase 2.
>   3. The books diverge from filed GST returns through locks and adjustments.
>   4. The MVP scope is too large for the build capacity.
>   5. The product is built before anyone confirms they will pay.
>
> ## Next
>
> - Reconcile C1 and H1–H7, and record this review verbatim.
> - The Review 1 resolutions table is still a placeholder, although `STATUS.md` says it is filled. Fill it.
> - Any finding you reject needs its own second-look call.
> - Then make the completion call, write the hand-off, and stop.

### Resolutions to Review 2

| ID | Severity | Resolution | Where |
|---|---|---|---|
| C1 | Critical | **Accepted.** Single business-use rule (§3.2); per-expense `personal_share_treatment`; corporation-owned/leased vehicles default to `corporation_bears_review` (→ `benefit_review` account, accountant flag); shareholder/employee-paid credits carry business share only. R6/R7/R8b rewritten. Whether personal use of a corporation vehicle is a taxable benefit is **a CPA question (Q22a), not asserted**. | ACCOUNTING-MODEL §3.2, R7, R8b; SCHEMA expenses; D-27 |
| H1 | High | **Accepted.** Every repeatable event is its own source row (`expense_payments`, `gst_hst_filings`, `opening_balance_sets`, `fiscal_year_closings`, allocation rows); `[:n]` removed. | ACCOUNTING-MODEL §3 preamble; SCHEMA §7; D-28 |
| H2 | High | **Accepted.** Draftable vs workflow-only classification (`ref.table_classes`, catalog test); guard via `current_user` of a dedicated owner role; feasibility on Supabase = Phase 2 spike with a stated fallback. | ACCOUNTING-MODEL §5; SCHEMA §7; D-29 |
| H3 | High | **Accepted.** `allow_manual_posting`; `shareholder_id` CHECK on loan lines. | ACCOUNTING-MODEL §2; D-30 |
| H4 | High | **Accepted at the time; now moot.** *(Superseded 2026-11-13 by owner decision OQ-6: no adjustment period exists; see Review 4.)* Adjustment period admitted dividend and payroll workflows for Owner/Accountant. | ACCOUNTING-MODEL §4; D-30 |
| H5 | High | **Accepted.** Date-equals-governing-date assertion; fiscal-year status check; period guard triggers on all dated source tables; void of locked-period invoice refused (credit note instead). | ACCOUNTING-MODEL §3 R2, §5; D-31 |
| H6 | High | **Accepted.** Registration by document date; tax_code with jurisdiction+rate; Quick Method YTD credit as a derived view. | ACCOUNTING-MODEL R1; SCHEMA §7; D-32 |
| H7 | High | **Accepted.** Accounts added: loans payable (principal never expense), corporate tax instalments/payable/expense, accumulated amortization + expense, customer credits, benefit_review. No workflow UI in MVP. | ACCOUNTING-MODEL §2; D-33 |
| M1–M5, M9, M11, M12 | Medium | **Accepted** as stated. | ACCOUNTING-MODEL §6.1; SCHEMA (2 dp, rule_code/rule_version) |
| M6 | Medium | **Accepted.** `customer_credits`; R4 rewritten; refund rule added. | ACCOUNTING-MODEL R4 |
| M7 | Medium | **Accepted.** `reporting_basis` dropped; cash-basis P&L cut from MVP. "Can a corporation report on cash basis?" → CPA (Q22c). | ACCOUNTING-MODEL §6; D-22 |
| M8 | Medium | **Accepted.** R15 is record-only. | ACCOUNTING-MODEL R15 |
| M10 | Medium | **Accepted.** Default = spec order; owner chooses 2a/2b split (Q13). I had presented the move as a recommendation within the roadmap; now explicitly the owner's call. | ROADMAP; Q13; D-26 |
| L1–L4 | Low | **Accepted.** Stale text fixed (RLS-POLICIES §1, attack row 1, job_runs line, ERD); `is_employee` dropped; `--action` colour separated from emerald; serif tabular-figure check added to Phase 1; deferred balance check on `journal_entries`. | various |
| Q17 cuts | — | **Not decided by me.** Presented to the owner as Q21 (cash-basis P&L cut is applied as D-22 because it is a gated item; AP/FX screens/disposal/loan UIs are owner decisions). | OPEN-QUESTIONS Q21 |

Rejected findings: none. Therefore no second-look call was required for Review 2.

**Top five risks (Fable Review 2, Q20) carried to the hand-off:** (1) accounting treatments ship without CPA validation; (2) the privileged posting path bypasses RLS and every database claim is untested until Phase 2; (3) books diverge from filed GST returns via locks and adjustments; (4) MVP scope exceeds build capacity; (5) building before anyone confirms they will pay.

---

## Review 3 — completion check (verbatim)

Scope: the full set of deliverables on disk and in the transcript after Review 1 and Review 2 reconciliation, checked against the Phase 0 prompt (Steps 1–7), CLAUDE.md §4–§6 and §12, and the honesty of the status claims.

> **Completion check: not ready to hand off.** It needs one edit pass, not a redesign. I read the post-review edits in this transcript; these are what remain.
>
> ## Blocking: statements that are not yet true
>
> 1. **URL verification is overstated.** `CRA-REFERENCES.md` says every URL was curl-confirmed, and `STATUS.md` says "all 22 CRA URLs".
>    - Nine listed URLs were never curled: `rc4088.html`, `when-to-pay`, `calculate-methods`, `business-expenses`, `what-psb`, `completing-t5-slip`, `t5-summary`, `gst-hst-records-keep` and the PDOC page.
>    - The spec's ten original Part 23 links share one "not re-fetched" row.
>    - Curl them and give each its own row, or relabel them.
> 2. **"Verified" in ARCHITECTURE §G means "a docs agent reported it".** CLAUDE.md §4 does not allow that.
>    - Spot-check the version facts yourself (`npm view next version`, likewise `@supabase/ssr` and `expo`; read-only), or relabel.
>    - "Verified-extracted" in `CALCULATION-BOUNDARIES.md` is not in your status key.
> 3. **`DECISIONS.md` marks about fifteen rows "Accepted"**, which the file defines as accepted by the owner. Use "Reviewed".
> 4. **The Review 2 C1 resolution says R6 was rewritten; the R6 row is unchanged.** It also lacks the H6 unregistered case (no ITC, tax into cost). Fix R6 and remove the "superseded wording" note in R8b.
> 5. **Five files still say "pre-review"** in their status line.
>
> ## Blocking: prompt items missing
>
> 6. Step 3A "user journeys" and Step 3C "migration strategy" are absent.
> 7. `loans` and `private.workspace_entitled` are referenced but never defined.
>
> ## Blocking: documents contradict each other
>
> 8. **`RLS-POLICIES.md` §1.4 and §5** still make payments and other income draft-only and describe the guard as a settable flag. ACCOUNTING §5 and D-29 say workflow-only and `current_user`.
> 9. **Stale text:**
>    - `numeric(19,4)` in ARCHITECTURE §G
>    - `(user_id,key)` in attack row 27
>    - the balance trigger "on `journal_lines`" in SCHEMA §6
>    - `dividends.tax_year` still a stored column
>    - MOBILE §2 lacks "drafts only"
>
> ## Fix now: gaps my own findings created
>
> 10. **Review 2 H4 widened the Accountant role.** The matrix denies the Accountant dividend declaration and payroll approval, but ACCOUNTING §4 now opens both in the adjustment period. Keep the matrix, let whoever holds the capability run those workflows, and make the widening an owner question.
> 11. **Review 2 H5 plus Review 1 M4 block normal work.** Paying or crediting an invoice dated in a locked month bumps that invoice row, and the period guard rejects the update. Billing unbilled time from a locked month fails the same way. Scope the guard to user-editable columns and add both cases to the test inventory.
> 12. **Review 2 H3 leaves the accountant no route for routine entries.**
>     - Add a manually postable `accrued_liabilities` account for year-end accruals.
>     - Add a typed GST adjustment workflow for corrections in the next open period (spec 14.3).
>     - Take the shareholder-loan accounts off the closed list. I asked only for `shareholder_id` on those lines, and closing them blocks the commonest year-end reclass.
> 13. **Workflow functions skip the lapsed and suspended test.** They re-check capability but not workspace state. Use one shared predicate for the helper and the workflows.
>
> ## Does not block
>
> - "Q13" means a Phase 0 review question in `FABLE-REVIEWS.md` and an owner question in `OPEN-QUESTIONS.md`. Prefix the owner questions (for example "OQ-13") and add a note; leave the verbatim review text alone.
>
> ## Then
>
> - Append this review verbatim as Review 3 with its resolutions, and update `STATUS.md`.
> - Write the hand-off, one page at most:
>   - a top line saying the advisor answered all four calls, with model identity from config
>   - a Step 1 line saying no skills or MCP tools were used
>   - the Critical and High findings
>   - the five risks
>   - accounts needed before Phase 1 and Phase 2
> - Stop. Do not init git or start Phase 1.

### Resolutions to Review 3

| # | Resolution | Evidence / where |
|---|---|---|
| 1 | **Accepted; found real defects.** I curled the nine missing URLs plus the spec's ten Part 23 links on 2026-11-13: the nine are HTTP 200; **three of the spec's own links return 404** (`types-operating-expenses`, `motor-vehicle-expenses`, `register-account`) and are recorded as stale, replacements not located. Each spec link now has its own row. Section B (vendor) URLs are stated as not individually curled. | CRA-REFERENCES intro and section A; STATUS |
| 2 | **Accepted.** Relabelled: "Source-checked" (docs agent reported) vs "npm-checked" (I ran `npm view`: next 16.4.6, @supabase/ssr 0.12.7, @supabase/supabase-js 2.119.0, expo 58.0.25, react-native 0.88.1, turbo 2.11.11). "verified-extracted" replaced by "model-extracted". | ARCHITECTURE §G; CALCULATION-BOUNDARIES; other docs |
| 3 | **Accepted.** Rows now say "Reviewed (adopted)"; "Accepted" is reserved for owner acceptance and the key says so. | DECISIONS |
| 4 | **Accepted.** R6 rewritten (business share, personal share per §3.2, unregistered case); "superseded wording" note removed. My earlier resolution text claimed this was done before it was; corrected here. | ACCOUNTING-MODEL R6, R8b |
| 5 | **Accepted.** Status lines updated in ten files. | all docs |
| 6 | **Accepted.** User-journey table (A.2b) and migration strategy (SCHEMA §10) added. | ARCHITECTURE; SCHEMA |
| 7 | **Accepted.** `loans` table defined; `private.workspace_entitled` defined (semantics incl. free-mode). | SCHEMA §7; RLS-POLICIES §1.3 |
| 8 | **Accepted.** RLS §1.4 and §5 split draftable vs workflow-only tables; guard via `current_user`. | RLS-POLICIES |
| 9 | **Accepted.** Money scale, attack row 27, balance-trigger location, derived `dividends.tax_year`, MOBILE "drafts only" fixed. | ARCHITECTURE, TENANT-ISOLATION, SCHEMA, MOBILE-STRATEGY |
| 10 | **Accepted at the time; now moot.** *(Superseded by OQ-6: no adjustment period; OQ-23 closed.)* Matrix unchanged. | ACCOUNTING-MODEL §4; OPEN-QUESTIONS OQ-23 |
| 11 | **Accepted.** Guard scoped to user-editable columns; legitimate locked-month cases and test cases added. | ACCOUNTING-MODEL §5b |
| 12 | **Accepted.** `accrued_liabilities` (2120) added; typed `workflow.post_gst_adjustment` (next open period, reason, review flag); shareholder-loan accounts stay manually postable with `shareholder_id` required. | ACCOUNTING-MODEL §2, §5 |
| 13 | **Accepted.** One shared predicate (`workspace_entitled` + workspace status) used by the RLS helper and every write workflow; exports exempt. | ACCOUNTING-MODEL §5; RLS-POLICIES |
| NB | **Accepted.** Owner questions renumbered `OQ-n` with an explanatory note; references updated outside the verbatim review text. | OPEN-QUESTIONS and all docs |

Rejected findings: none. **Caveat:** the edits made in response to Review 3 were **not** sent back to the advisor for a further pass (the advisor said to apply them, record the review and stop). They have not been re-reviewed.

---

## Review 4 — owner-driven revision (verbatim)

Context: after the owner approved Phase 0 (2026-11-13) and answered OQ-1/2/4/5/6/8/12/13/21/23, I revised the period-lock design (unlock and relock instead of an adjustment period, D-7), the MVP cut line (D-34) and the Phase 2 split, and consulted the advisor as CLAUDE.md §5 requires for ledger and period-lock changes. Scope given: ACCOUNTING-MODEL §4, DECISIONS D-7/D-34, ROADMAP, OPEN-QUESTIONS answers; four points: weakening of "locked", the proposed closing-entry exception, interaction with guards and GST snapshots, contradictions with earlier reviews.

> **Fable review 4: owner-driven revision (D-7 unlock and relock, D-34, the Phase 2 split).** One Critical, three High. Unlock and relock itself is sound: it is the spec's own Part 35 wording. The problems are what it does to a filed return and what the edits left behind. Items marked *verify* are from my recall.
>
> ## Critical
>
> **C1. Unlocking a filed month makes the filed GST/HST return mutable.**
> - Reverting the period to `prepared` erases a fact. The return went to CRA and the app cannot un-file it; spec 14.3 sends later corrections to the next open period.
> - Review 2's GST guard went with the adjustment period. `allow_manual_posting` stops free-form entries only, so an expense, void or credit note dated in the unlocked month still changes filed figures.
> - Re-filing is undefined: nothing says whether the second R13 posts the whole return or the difference.
>
> Fix:
> - Unlock never changes `filed`, and the MVP has no amended filing.
> - Every tax-coded line carries the GST/HST period it is reported in. The default is the period containing its date; if that period is filed, the workflow assigns the next open one and flags accountant review. *Verify with the CPA* which corrections may be reported late.
> - The worksheet and the R13 control total group by that column and exclude filing entries.
> - Test: lines attributed to a filed period always equal its snapshot.
> - The owner was told "a refiling may be needed". Tell them unlock does not un-file, and get a yes.
>
> ## High
>
> **H1. The closing-entry exception breaks CLAUDE.md §7** ("Nothing can be posted into a locked period") and makes that pgTAP invariant conditional. It is not needed.
> - `close_fiscal_year`, in one transaction, takes the last month's row lock, unlocks, posts, relocks every month and closes the year.
> - `post_entry` keeps no exception. Reopening works the same way, with the reversal dated at year end.
>
> **H2. D-34 keeps features the documents say are not built.** ACCOUNTING §2 and SCHEMA §7 still say the loan and tax-instalment screens come later.
> - Missing: numbered posting rules, workflow functions, verifiers, matrix rows, columns for `corp_tax_instalment_payments` and a roadmap phase.
> - Required instalment amounts stay uncalculated.
> - For unpaid bills, add the invariant A/P = Σ unpaid expense balances.
>
> **H3. The owner was told the gate would cover the ledger; the documents put it after 2a only.** My M10 wording caused that.
> - Add a stop-and-report at the end of 2b (no direct DML, isolation, invariants, concurrency) before Phase 3, and split the ROADMAP row in two.
> - A fresh session reads only CLAUDE.md, STATUS and the prompt. Put the split in STATUS and ask the owner about a `prompts/02b` file; `prompts/04` still tells that session to build the ledger.
>
> ## Medium
>
> - **M1. Lock history.** Relocking overwrites `lock_source` and the reason. Add an append-only lock-events table with a trial-balance snapshot per lock; spec Part 18 asks for one and only the GST snapshot exists.
> - **M2. `closing` status** is undefined. Drop it (the preview is a computation) or define it. Reopen only the latest closed year.
> - **M3. Guard triggers** must take the same period-row lock as `post_entry`, or an edit can race a relock.
> - **M4. Nothing prompts a relock.** Add a dashboard insight and a year-end checklist line.
> - **M5. OQ-23 is recorded as an owner decision.** The owner's reply asked for a responsibility notice and did not answer the role question. Without an adjustment period the question is moot: mark it so, and record the notice as the instruction.
> - **M6. Stale records.**
>   - The OQ-6, OQ-21 and OQ-23 rows still show the old text.
>   - The Review 2 H4 and Review 3 #10 resolutions need "superseded by OQ-6" notes; leave the verbatim text alone.
>   - STATUS lacks the decisions, the repository and the fact that the second commit is local only.
>
> ## Low
>
> - **L1.** Add the home-drive backup to the data-location register and the lawyer's list.
>
> ## Your four points
>
> 1. **Weakening:** acceptable with C1, M1 and M4.
> 2. **Closing exception:** reject it (H1).
> 3. **Guards and snapshots:** C1, M1, M3.
> 4. **Contradictions:** H2, H3, M5, M6. Review 2's H4 is moot; its H3 and H5 still stand.
>
> ## Next
>
> - Reconcile C1 and H1–H3, record this verbatim as Review 4, update STATUS and commit.
> - Put the two confirmations to the owner (C1, the 02b prompt), then stop.

### Resolutions to Review 4

| ID | Resolution | Where |
|---|---|---|
| C1 | **Accepted.** Unlock never un-files; `gst_hst_period_id` on tax-coded lines (default period containing the date, else next open period + review flag); worksheet/R13 group by it and exclude filing entries; snapshot-equality test; amended filing out of scope; owner confirmation asked (OQ-24); CPA question OQ-22 covers which corrections may be reported late. My earlier owner-facing wording ("a refiling may be needed") was wrong and is corrected. | ACCOUNTING-MODEL §4 rule 3, R13; SCHEMA; D-35; OQ-6, OQ-24 |
| H1 | **Accepted.** No exception in `post_entry`; `close_fiscal_year` unlocks, posts, relocks, closes in one transaction; reopen = same in reverse, latest year only. | ACCOUNTING-MODEL §4 rule 5; D-7 |
| H2 | **Accepted.** R21–R23, workflow functions, verifiers, matrix row, `corp_tax_instalment_payments` columns, roadmap placement (Phase 5), required instalments not calculated; A/P and loan invariants added. | ACCOUNTING-MODEL §2, §9; SCHEMA §7; RLS-POLICIES matrix; ROADMAP |
| H3 | **Accepted.** ROADMAP now has separate 2a and 2b rows, each with an owner gate; STATUS records the split; owner asked about prompt files (OQ-25). | ROADMAP; STATUS; OQ-25 |
| M1–M4 | **Accepted.** `period_lock_events` with trial-balance snapshot; `closing` status dropped; guard triggers take the same period-row lock; relock prompts. | ACCOUNTING-MODEL §4; SCHEMA; D-36 |
| M5, M6 | **Accepted.** OQ-23 closed as moot with the owner's notice instruction recorded; stale OQ rows corrected; supersession notes added to Review 2 H4 and Review 3 #10 resolutions; STATUS updated. | OPEN-QUESTIONS; this file; STATUS |
| L1 | **Accepted.** Home-drive backup added to the vendor/data-location register; lawyer-review question OQ-26. | ARCHITECTURE §G; OQ-26 |

Rejected findings: none. The edits made in response to Review 4 have **not** been re-reviewed by the advisor.

---

## Review 5 — Phase 1 kickoff consultation (2026-11-13)

Called after orientation and before any code. Summary of the advisor's reply (condensed, not verbatim):

- Freeze stack and layout first: verify peer ranges of the new majors (TS 7, ESLint 10, Tailwind 4.3, Zod 4, Vitest 5, pnpm 12) instead of writing config from memory; read pnpm 12's build-script policy; run the Expo spike; run or explicitly defer the PDF and OpenAPI spikes and record each outcome; set `packageManager`, `engines`; disclose the `~/.local` Corepack install.
- Money module: private `Decimal.clone`, strings only (reject numbers at type and runtime), fixed 2-dp output with no exponent and no `-0.00`, only named rounding functions, tests for negative halves, > 2^53, largest-remainder invariants and ties; `format()` lives in domain.
- Dates: date-only strings, no local-time `Date` maths, injected clock, fiscal helpers accepting explicit year ranges (D-8), tests for Feb 29, DST in `America/Toronto`, near-midnight instants; do not rely on `Temporal`.
- Tokens: test contrast for every pair in both themes; verify font licences; build a dev-only component gallery.
- Nothing may pretend to work: login/register validate then say sign-in is unavailable; inert corporation switcher; omit search, notifications, period selector; no invented prices/emails/screenshots; honest empty dashboard.
- One Playwright script for axe × themes, screenshot matrix and keyboard checks; actually open the screenshots. Push the branch for CI, else report CI unverified. No Sentry/Vercel/Supabase cloud resources (stop gate 4); build error boundaries and a no-op reporter.

### Resolutions to Review 5

| Advice | Resolution |
|---|---|
| Verify versions and peers | Done; TS pinned 6.0.3 (D-38), ESLint 10 with plugin caveat (D-39), fresh-release exclusions removed (D-41). |
| Expo spike | Done, bundling only (D-46). |
| PDF and OpenAPI spikes | **Not done**, recorded as deferred (D-45). Not a silent skip. |
| Money and date rules | Implemented and tested as advised (D-47). Two expectation errors found by tests were mine, not the code's (a hand-computed date; a wrong Feb 28 year-end expectation), verified against `Date.UTC` before changing the tests. |
| Contrast, gallery, visual review | Done (D-43, D-44); only 8 of 66 screenshots were individually viewed. |
| Honest UI | Implemented; keyboard test asserts the "not available" message and that the sidebar lists only Dashboard. |
| CI and cloud resources | CI file written; push status in STATUS. No cloud resources created. |


---

## Review 6 — Phase 1 completion check (2026-11-13)

Called after the work was committed, before declaring Phase 1 complete. Verdict: **not complete**; two exit criteria unmet at that moment. Summary of the reply (condensed, not verbatim):

- **Blocking:** (1) "CI is green" not observed, and everything had run on Node 26 only; run the CI commands locally, check pnpm's engines against Node 22, push the phase branch and watch all jobs. (2) "Every shell page reviewed by screenshot" not met (7 of 66 viewed; Features, Pricing, About, Contact, Privacy, Terms, Login never opened); add open-state captures (drawers, dialog, select, date popover, toast, error forms, "not available" alert).
- **Fix now:** `isoDateInZone` invalid-`Date` check was dead code (swallowed as a time-zone error); `MoneyInput` left the parent's old valid value beside a visible error; `quarterPeriods` produced a stub period for a mid-month start; Features copy overpromised GST/HST; axe ran only at desktop width with overlays closed.
- **Record truthfully:** screenshot counts differed between files; D-37 overstated the peer check; `tests/` dirs are untracked; undocumented departures (hand-written Radix vs shadcn CLI, drawer vs bottom nav, `apps/web/e2e`, `no-restricted-imports`); STATUS rewrite dropped the owner-decisions block.
- **Disclose:** `pkill -f next-server` may have stopped other projects' Next servers; Docker images pulled; Corepack in `~/.local`; Supabase ports moved to 544xx; Playwright browser installed.

### Resolutions to Review 6

| Finding | Resolution |
|---|---|
| CI unobserved | Ran `pnpm install --frozen-lockfile` and the e2e command with `--grep-invert screenshot` locally (33 of 101 tests ran, so the flag is forwarded); pnpm 12.18.0 engines `node >=18`. Pushed `phase-1-foundation` (only): GitHub Actions run 43552555664, jobs `verify`, `e2e`, `database` all **success** (Node from `.nvmrc` = 22). |
| Screenshots | 19 distinct captures of 84 opened and read, covering every route at least once (home, Features, Pricing, About, Contact, Privacy, Terms, Login, Register, Dashboard, gallery) and the open states. The other 65 are the same layouts at other widths/themes and were **not** individually viewed. Found and fixed: the select capture was taken before the list rendered (test timing, not a UI bug). |
| Defects | All five fixed with tests: timezone `RangeError` ordering, `MoneyInput` clears the value on invalid text, quarters on month boundaries (D-49), Features copy, axe at 375 px and on open drawer/dialog/select/date popover/toast in both themes. The extra axe coverage found two real issues: the calendar's day buttons failed WCAG 2.5.3 label-in-name (fixed with an en-CA label) and an `aria-hidden-focus` report while a Radix Select is open (kept as a documented, test-scoped exemption after tabbing showed focus cannot leave the list). |
| Records | D-37 corrected; D-48/D-49 added; STATUS rewritten with the owner-decisions block restored and disclosures added. |

Rejected findings: none. The final edits were **not** shown to the advisor a second time.

---

## Review 7 — Phase 2a design and migration review (2026-11-14)

Two consultations before the security tests were treated as results. (1) After orientation and the first spikes, before any schema was written. (2) After the migrations, every deployed policy (printed from `pg_policies`), the `EXPLAIN` output and the pgTAP/catalog suites existed. **Honest sequencing note:** the phase prompt says Fable reviews the final migrations and every policy *before* the security tests run. The first isolation suites were run during development (to find bugs) before consultation 2; the review therefore came after a first green run, and the full suites were re-run after the fixes below. Summary of the advice (condensed, not verbatim):

**Consultation 1.** Spike 3's trigger step had not run (re-run: done, D-52); record negative results too (hosted behaviour unverified); a `USING (true)` policy for the definer role adds no isolation (stated in D-52); policy helpers owned by a non-bypass role must not recurse (they read only tables whose policy for that role does not call a helper); check whether `postgres` can grant the role SELECT on `auth.users` (it cannot get schema USAGE: narrow postgres-owned reader chosen); default privileges give new tables TRUNCATE to anon/authenticated (revoked; catalog test checks effective privileges); only the global `REVOKE ... FROM PUBLIC` removes PUBLIC's EXECUTE (tested); partitions queried directly use their own RLS (RLS on, no grants, tested); a `security_invoker` view needs USAGE and SELECT on the base (granted on the parent only; contradicts SCHEMA §1.1 "owner only", recorded); `graphql_public` exposed by default (removed); spike 4 must go through the gateway; spike 2 must run as `authenticated` at volume and say ledger `EXPLAIN` is deferred; CI must run storage/realtime/auth; pgTAP `set role` is not "real authenticated requests" (HTTP suites added); the removed-member test must replay a token minted before removal (done); Google needs an owner-created client (config-ready, untested); ship the conservative Viewer default and flag OQ-3; record departures from SCHEMA §3 as decisions.

**Consultation 2 (blocking findings and resolutions).**

| # | Finding | Resolution |
|---|---|---|
| 1 | **High.** Read-only states block access *reduction*: `member.manage`, `member.manage_limited`, `security.manage` were `is_write`, so a lapsed/suspended/closed workspace could not remove a member, revoke an invitation or revoke a support grant, while `accept_invitation` still admitted people to a lapsed one. | New non-write capabilities `member.remove`, `member.remove_limited`, `security.revoke`; `billing.manage` and `workspace.close` made non-write; `accept_invitation` now requires the workspace to be entitled; tests for lapsed and closed states (`035-…`). |
| 2 | **High.** A removed or demoted inviter's invitations stayed valid (an Admin could invite a second address, be removed, and rejoin as Bookkeeper). | `deactivate_member`, role change and scope change revoke the member's own pending invitations; `accept_invitation` re-checks the inviter (active, all-scope, role may issue that role); tests. |
| 3 | **High.** Re-inviting an address revoked any pending invitation without a role-ceiling check (an Admin could cancel the Owner's Admin invitation). | The ceiling is checked on the invitation being replaced; `revoke_invitation` uses the removal ceiling; tests. |
| 4 | **Evidence.** The heavy-user `EXPLAIN` had 2 corporations, not 598 (memberships inserted after corporations got no access rows). | Re-seeded and re-run: 602 corporations, D-51. The unbounded audit-view partition scan is recorded and the API bounds it. |
| 5 | `private.current_user_id()` replaces `auth.uid()` and pgTAP sets claims by hand. | HTTP tests prove PostgREST populates it; Storage and Realtime tests prove the same; a pgTAP test asserts equality with `auth.uid()` (D-53). |
| 6 | "Verified email" depends on configuration (`enable_confirmations` was false). | Turned on; HTTP test: an unconfirmed sign-up gets no session and cannot sign in; hosted setting listed as a limitation. |
| 7 | A member can mint signed URLs with any expiry through Storage. | Tested and recorded (D-54, SECURITY-LIMITATIONS 4); policy kept as defence in depth; owner may choose the tighter option. |
| 8 | Departures from the Phase 0 documents must be recorded as decisions and RLS-POLICIES.md rewritten. | D-59; RLS-POLICIES.md rewritten to the deployed state. |
| — | Test gaps: no corporation-scoped Accountant in the world; no `revoke_invitation` tests; ceiling duplicated in SQL and TypeScript. | `zed` (scoped Accountant) and tests added; revoke tests added; SQL ceiling checked against the TypeScript matrix for every role pair (`permission-matrix.test.ts`). |
| — | Housekeeping: foundation migration cites D-50 to D-57; `config.toml` exposed `graphql_public` and not `workflow`; CI `database` job excluded storage and realtime. | D-50 to D-57 written; config corrected; CI starts the full stack. |
| — | Lower priority: leftover `corporation_members` rows on re-join; 42501-versus-P0002 membership oracle in `change_member_role`. | Rows deleted on re-join; callers who manage nobody get the same answer for any target (tests). |

## Review 8 — Phase 2a completion check (2026-11-14)

Called with everything committed and the suites green. Verdict: **not complete**; no new cross-tenant hole found in the deployed policies and functions, and the three Review 7 findings confirmed fixed. Summary (condensed):

| # | Finding | Resolution |
|---|---|---|
| 1 | **Blocking.** CI has never run; STATUS says the branch stays unpushed. | Branch pushed for CI only (no PR); result reported in the hand-off; STATUS line corrected. |
| 2 | **Blocking.** Auth flows listed as real were never exercised (E2E injects cookies; the browser walk covered register, confirm and onboarding only): password login, TOTP at login and enrolment in the UI, logout, magic link, reset. | `e2e/auth-flows.spec.ts`: 7 real flows through the UI with mail read from Mailpit (login and logout with redirect, sign-in audited, reset with old password refused, magic link, reused link, TOTP enrol and challenge incl. a wrong code). |
| 3 | **Blocking.** The MFA gate is weaker than D-59 (7) implies: a password-only session can enrol a factor and pass `aal2`. | Added to SECURITY-LIMITATIONS 17 and D-59; put to the owner. Not fixed (needs a policy decision). |
| 4 | **Blocking.** Storage test "single-use token" minted a second URL instead of reusing the first. | Replaced with real reuse of the same token before and after finalize (both refused; file unchanged). |
| 5 | Add: Data API bypasses API rate limits; logout does not revoke an access token (confirm); closed workspace has no reopen. | SECURITY-LIMITATIONS 18 to 20; the token claim was **tested** (old access token still passes after sign-out, refresh token revoked). |
| 6 | Housekeeping: re-run `pnpm verify` at the final commit; restore dropped Phase 1 items in STATUS; record Review 8; replace the stale pause note. | Done (see STATUS "Carried from Phase 1"). |

Rejected findings: none. Fable did not see the final edits after these fixes (it is not asked a third time).

## Review 9 — MFA gate design (2026-11-14, after the owner's answers)

Called before building the owner's chosen MFA fix. Fable was shown the design, **not the final code**. Summary: a factor-age rule is the right direction but the proposed wording ("a factor older than 24 hours exists") fails if a second factor is added beside the old one, so the rule must be "aal2 and no verified factor younger than 24 hours"; probe `auth.mfa_factors` before choosing the timestamp (a column that moves on every challenge would lock everyone out); a second narrow postgres-owned reader is needed and the catalog allowlist must be updated deliberately; ship as a ninth migration (migrations are immutable after the gate); test that an `aal1` session cannot add or remove a factor beside an existing one; check for an enrolment notification email and prove it; reword limitation 17 as "delayed, not closed"; pgTAP and the HTTP MFA test must change; tell the owner that the option they chose does not by itself stop a thief and state the cost; record the seven owner answers.

| Advice | Resolution |
|---|---|
| "No young factor" wording | Built exactly so (`mfa_factor_state`); pgTAP covers old + new factor, 23 h vs 25 h, no factor, aal1 with an old factor |
| Probe timestamps | `updated_at` moves on every challenge (probed, rejected); `created_at` is the enrolment start; `min(mfa_challenges.verified_at)` used |
| aal1 enrol/unenrol | Probed: unenrol refused at aal1; a duplicate-name enrol was refused for an unrelated reason, so the stricter rule stays regardless |
| Notification email | Enabled in `config.toml`; HTTP test reads it from Mailpit |
| Tests flipped | HTTP test: enrol-then-transfer refused, refused after sign-out and fresh TOTP sign-in, allowed after backdating |
| Tell the owner | Done in the hand-off: the thief can still wait a day; only the email makes the delay useful; a new Owner waits 24 h |
| Record answers | D-63, OQ-3, STATUS |

## Review 10 — Phase 2b design consultation (2026-11-14)

Called after reading the specs and migrations 1 to 9 and before writing any ledger SQL. Fable was shown the design in my working notes (tables, `post_entry` order, workflows, test plan), **not code**. Advice (condensed; verdict: design sound, fold these in; none needs the owner):

| # | Advice | Resolution |
|---|---|---|
| 1 | `010-catalog.test.sql` scopes every assertion to `our_schemas`, which had no `ledger`: add it first; extend the service_role allowlist and the policy-column index list; assert update/delete/truncate triggers on the append-only tables and that `nl_workflow` has no UPDATE/DELETE/TRUNCATE on them | Done; plus registry, ownership, guard, enabled-trigger assertions (35 in all) |
| 2 | The brief names "parallel numbering" but nothing is numbered in this phase: exercise a sequence row lock in the test workflow or report it deferred | Test-only numbering table in the example workflow; Node test proves gapless numbers 1..20 and no gap after refused posts. The real `number_sequences` is Phase 3 |
| 3 | If `post_adjustment` is the "worked example" and ships in a migration it is a live posting route | Example is test-only (D-71); `post_adjustment` deferred |
| 4-8 | Target-less `ON CONFLICT` then re-select by key (nothing found = second reversal: raise); hash a normalised payload, reject scale above 2; store the top-level transaction id, not `xmin`; re-check the key if the period is locked; the registry row decides restricted accounts, no DML grant, `regprocedure` | All built (D-65) |
| 9 | `FOR SHARE` needs UPDATE privilege and an UPDATE policy: the period guard must not require it of the member session | Guard is SECURITY DEFINER owned by `nl_workflow` (D-70); verified |
| 10 | Compute the snapshot in a separate statement after the `FOR UPDATE` returns; that is also the race test's assertion | Built; asserted over 30 races (D-66) |
| 11-12 | Lock the year row first, then periods in `period_start` order; unlock needs a reason, an audit row and an Owner notification | Built |
| 13-14 | Plain dimension columns, list missing FKs, no stub tables; key the shareholder check on the `system_key` prefix; `btree_gist` | Done; LEDGER-LIMITATIONS 4 |
| 15 | Seed from a trigger with a backfill rather than an RPC; decide short first year and mid-month year ends; test Feb 29 | Done (D-68); `083-ledger-calendar.test.sql` |
| 16 | `report.read` on raw lines exposes payroll and shareholder-loan lines; `authenticated` USAGE on `ledger` departs from SCHEMA §1.1: record both | LEDGER-LIMITATIONS 15, 16; D-64 |
| 17 | Probe whether `postgres` can set `session_replication_role`, disable triggers or `SET ROLE nl_workflow` | **Probed: it can do all three.** LEDGER-LIMITATIONS 1; detective catalog test added |

Rejected findings: none.

## Review 11 — Phase 2b code review (2026-11-14)

**Honest sequencing note:** the prompt asks for Fable to review the ledger migrations, `post_entry` and the guard triggers **before the tests are run**. The migrations were written after Review 10 and the pgTAP and concurrency tests were run during development, **before** this review (the Node concurrency test found a real defect first: the deferred trigger could not run at COMMIT under `service_role`, D-64). This review saw the code **and** the passing suites. Everything was re-run after the fixes below. Verdict: core sound, evidence real, not ready for the gate until items 1 to 4 were fixed.

| # | Finding | Resolution |
|---|---|---|
| 1 | Reversals compared only account and amounts; two callers hand-built flipped lines; the example dropped `tax_code` and `shareholder_id`, so a copied void would not net in a report by tax code | `ledger.reversal_lines` is the one builder; the mirror check compares shareholder, tax code, currency, foreign amount and rate (`gst_hst_period_id` free); tests for a missing tax code and a different shareholder |
| 2 | `private.guard_period_locked` returned NEW on every path: attached BEFORE DELETE it silently skips the delete | DELETE handled (old date checked, OLD returned); tests: refused in a locked month, and an allowed delete really removes the row |
| 3 | `workflow_gate` enforces read-only states only for write capabilities | The gate refuses a read capability (22023); test |
| 4 | The benchmark script disables triggers and commits undeletable rows | Refuses to run without an explicit confirmation variable and unless the database holds no non-benchmark ledger rows |
| 5 | Say the tests ran before this review; re-run everything | This note; all suites re-run (STATUS) |
| 6 | Run pgTAP on the database as integration leaves it; check CI order; one 082 assertion counted across corporations | Run without a reset: 602 assertions pass; the assertion is scoped to A1; CI runs `test:db` on a fresh database before `test:integration` |
| 7 | Run the concurrency file about ten times; add post-versus-unlock | Ten consecutive runs, 14 tests each, all pass; unlock race added |
| 8 | `fiscal_years` capped at 366 days; a corporation's year may run to 53 weeks (recalled) | Cap relaxed to 371 days; unverified, listed (D-72, LEDGER-LIMITATIONS 9) |
| — | Owner confirmations; limitations list; docs; add `ledger` to the unreachable-schema test | Done: STATUS "Owner decisions", LEDGER-LIMITATIONS, docs updated, `stack-and-claims.test.ts` lists `ledger` |

Rejected findings: none.

## Review 12 — Phase 2b completion check (2026-11-14)

Called with everything committed and the suites green locally. Verdict: **not complete**; no bypass an API role can reach was found that the probes (direct DML, definer functions, role switching, trigger disabling) missed. Four blocking items, all resolved:

| # | Finding | Resolution |
|---|---|---|
| 1 | CI has not run; STATUS said the branch was pushed | Branch pushed; CI run recorded in STATUS |
| 2 | Close and reopen looked the request id up before taking the year lock: two parallel calls with one id would give the second a conflict instead of the first's id | The request id is re-checked after the `FOR UPDATE` (as `post_entry` does for its key); Node test: three parallel closes and three parallel reopens each return one closing record |
| 3 | Records not true: wrong date, "2a not merged", decisions marked Accepted (reserved for the owner), no Review 12 | Dates corrected (session date 2026-11-14), STATUS corrected, D-64 to D-73 marked "Reviewed by Fable, awaiting the 2b owner gate", this entry |
| 4 | Spec text still contradicted the build (`p_payload_hash`, `status (posted)`, eight views, restricted list, codes 6150 and 6860) | Fixed in place in ACCOUNTING-MODEL §2 and §5 and SCHEMA §6, not only by an override note |
| 5 | Backfill block never run with a corporation present | Run once for real (STATUS) |
| 6 | Mutation checks predated Review 11 and none touched the lock check | Re-run; lock-check mutation added and detected |
| — | Untested list; 083's short-first-year case compared `current_date` with the corporation's Toronto date | Listed in STATUS; 083 now uses the Toronto date; the catalog test pins the `nl_workflow` update columns |

Rejected findings: none.

## Review 13 — Phase 3 design, before any SQL (2026-11-14)

Sequencing, stated plainly: called **after** reading the Phase 3 prompt, the spec parts, SCHEMA, the 2a/2b migrations, the API guards and the UI patterns, with the design written out in the transcript, and **before the first line of SQL**. The advisor had not been shown the departures from SCHEMA listed in Review 14 finding 8 (they were decided while writing the migrations); that is why they are reviewed after the fact in Review 14.

| # | Finding | Resolution |
|---|---|---|
| 1 | Read `010-catalog`, `050-data-api-guard`, the body of `guard_period_locked`, ACCOUNTING-MODEL §5.1 and the 2b hand-over first | Done for the first three and the hand-over; §5.1 was **not** read then (Review 14 finding 7) |
| 2 | Shareholders and bank accounts may not be plain CRUD (SCHEMA gives each a `ledger_account_id`; only `nl_workflow` writes the ledger) | Decided: no ledger account in Phase 3, created by the Phase 4 posting workflows (D-81) |
| 3 | The `journal_lines.shareholder_id` foreign key may break the 2b tests that post made-up shareholder ids | It did (one pgTAP fixture, 081); the fixture now creates the shareholder. Disclosed in STATUS |
| 4 | Direct DML leaves holes: archive is `record.archive` (Owner, Admin) but Bookkeepers hold `client.write`; Zod is bypassed by PostgREST; `created_by` and `invoiced` must be unreachable; pin privileges per column | `guard_archive` trigger; every rule is also a CHECK; column grants only; stamp trigger; `invoiced` only for `nl_workflow`; the catalog test pins all 84 writable columns (D-74) |
| 5 | Keep both `contract_type` and `billing_model` | Kept, with a vocabulary (D-76); owner to confirm |
| 6 | The period-guard catalog check must be able to fail; decide `time_entries` explicitly | Registry column, a check proven to fail on a throw-away table, `time_entries` exempt with the reason (D-79) |
| 7 | Preview: read the row through RLS before storage; serve the stored type with `nosniff`; prove image and PDF render under the CSP | Done (D-78); image in e2e, PDF in a real Chromium |
| 8 | Hide the activity tab without `audit.read`; child rows carry the parent id; reporting preference is undefined in the spec | Done; OQ-27 |

Rejected findings: none.

## Review 14 — Phase 3 completion check (2026-11-14)

Called with everything committed and pushed and the suites green locally (843 pgTAP assertions, 68 + 46 integration tests, 232 e2e tests at that point). Verdict: **not complete**.

| # | Finding | Resolution |
|---|---|---|
| 1 | NL010/NL011 reached the API unmapped: an opening-balance date in a locked period was a 500 | Mapped to plain 409s (D-75); a handler test locks the current month through the workflow and expects `period_locked` |
| 2 | Setup step 4 passed `onCancel={() => undefined}` to the client and contract forms: a button that did nothing | `onCancel` is optional; the button is not rendered there |
| 3 | `timeListQuery.clientId` was accepted and ignored | Implemented through the client's contracts; tested |
| 4 | CI runs the e2e job with `--grep-invert screenshot` and the populated-page axe test had "screenshots" in its title, so it would never have run in CI | Split: `data pages: axe …` runs in CI, `screenshot data pages …` does not |
| 5 | "Tenant check on every one" covered only some handlers | A test calls **every** handler under `/corporations/[corporationId]` (46) as a user of another workspace and expects 404 |
| 6 | Exit criteria not shown: only about nine screenshots viewed; time grid at mobile width never viewed; no error state exercised | The mobile timesheet was a seven-column table needing sideways scrolling: replaced by per-day cards below 640 px (viewed). Error states (unknown client, duplicate number, field error) and the Viewer and Bookkeeper views are e2e tests. The count of screenshots actually opened is in STATUS |
| 7 | ACCOUNTING-MODEL §5.1 unread when the bank and shareholder account deferral was decided | Read: §2 names `bank:<id>` and `shareholder_loan:<id>` as per-record accounts and §5.1 does not say when they are created; the deferral does not contradict it. Phase 4 requirement recorded (D-81) |
| 8 | Departures from SCHEMA never put to review: no `ledger_account_id` or `employee_id`; no `number_sequences`; `tags text[]`; the billing-model vocabulary, `recurring_interval_days` and `archived` contract status; no supplier defaults or `fiscal_year_basis`; the opening-balance tables | Recorded (D-76, D-78, D-80, D-81) and listed for the owner; the advisor judged them acceptable for Phase 3 if recorded |
| 9 | Disclose changes to Phase 2 artefacts; list what is not built; list unverified items | STATUS |
| 10 | `gst_period_start` gives the wrong quarter for a year end on the 29th to 31st that is not a month end; deregistering on a method's start day left the method open; the setup card copy contradicted its logic; README and banner stale | Quarters tested for month-end year ends and the limit documented (D-77); deregistering is refused while a method starts on or after that date (3 assertions); copy and a Guided setup menu item added; README and banner updated |

Rejected findings: none.



## Review 15 — Phase 4 design, before any SQL (2026-11-14)

**Verdict:** the direction is sound, and single `ar`/`ap` with no per-client or per-supplier accounts matches ACCOUNTING-MODEL §2 (record it as a decision). Don't write migration 16 yet, though: the reading gap and items 1–7 below change the schema.

**Read first (required by the task or prompt, not yet opened)**
- FABLE-REVIEWS 2, 4, 13 and 14; RLS-POLICIES §9; LEDGER-LIMITATIONS 21–25; OQ-27 and OQ-28.
- Spec 11.1, 15.3, 33, 34 and the Part 18 invoicing, expense and vehicle tables. Parts 33 and 34 decide whether R8/R9/R9b quick actions and R16 transfers and card payments belong in groups 2 and 6.
- SCHEMA.md §5 in full. Your grep shows it already specifies invoices as `draft/issued/void` with derived paid states, `expense_payments`, `credit_note_applications` and `recurring_period_key`. Build to that.
- D-74 to D-81 were cut at 900 characters; read D-81 whole.

**Design fixes before SQL**
1. **Account codes.** Cards at "2110+" hit `accrued_liabilities` at 2120 after ten cards, codes are unique per corporation, and users can add accounts. Allocate the next free code under the corporation row lock, and test two concurrent first postings.
2. **Bank account type.** `account_type` and `currency` are updatable by `authenticated` today. Freeze both once `ledger_account_id` is set, and make that column a composite foreign key.
3. **`nl_workflow` on Phase 3 tables.** `bank_accounts` and `shareholders` are FORCE RLS with no `nl_workflow` policy or grant. Add them, check `time_entries` too, and check how `stamp_actor` and `audit_row` behave under `nl_workflow` with `app.actor_id`.
4. **Line tables.** `guard_financial_transition` reads `status`, so it raises on every write to a table without one. Copy the `opening_lines_require_draft` pattern, and save header plus lines in one RPC as `save_opening_balances` does. Bump the parent's row version on any line change; the workflow checks it under the lock.
5. **Time billing.** A status flag alone races. Use a link table unique on the time entry, written only by a workflow function. Release entries on line removal, draft delete and void, and make the double-billing test concurrent.
6. **Verifiers per account class, not one total.**
   - Invoice: Dr `ar` = total, Cr `gst_collected` = stored tax, revenue per account = Σ stored lines, date = issue date.
   - Payment: bank = amount, `ar` = allocations made with it, remainder to `unapplied_receipts`, and no revenue account.
   - Expense: credit = total for bank, card or A/P, but the business share only when shareholder- or employee-paid.
7. **One event per source row, forever.** The source triple is unique, so a voided document cannot re-post under the same event. A correction is a void plus a new row. Cap each allocation at the invoice balance, taking invoice row locks in id order.
8. **Split rounding.** Use largest remainder so the debits equal the credit exactly, and write the §3.2 three-treatment golden test.
9. **Read models.** Balances, derived status and the loan statement should be `security_invoker` views. Viewer holds `invoice.read`, so check which capability ledger RLS demands before deriving invoice balances from ledger lines. Deriving from source rows and letting the reconciliation test prove equality is safer.
10. **Freeze at issue.** Snapshot the client and corporation details on the invoice, or the PDF changes when a client is edited.
11. **`gst_hst_period_id`.** No GST period table exists yet. Leave it null and record that as a decision and a limitation.
12. **Rates and GIFI.** Don't seed from recall. Have the `docs` agent fetch the CRA pages and the RC4088 PDF and return quoted rows with URLs, then check them yourself. Anything unconfirmed stays unmapped or `model_extracted` and is labelled an estimate on screen. Passenger-vehicle ITC and Quick Method remittance stay record-and-flag per CALCULATION-BOUNDARIES.

**Catalog and API touch list (disclose in STATUS)**
- The registry `results_eq` list in `010-catalog`.
- The `nl_workflow` update-column list, if chart edits touch `ledger.accounts`.
- The policy-index list (test 11).
- `ref.table_classes` with `posting_date_column` for every dated table.
- NL013 and 23505 in the API error map.

**Process**
- Build in strict prompt order, one vertical slice per group: DB, domain, API, UI, tests, commit, review.
- Group 1 also needs opening-balance posting (including the shareholder-loan balance and opening receivables), `post_adjustment`, chart customisation and GIFI. None of these is in your design list.
- If all six groups won't fit, stop at a group boundary and say so in STATUS. Leave no half-built screens.
- Record this consult as Review 15.
- Add the "will not do" lines the session protocol asks for.

**Resolutions (Phase 4 session):**

| Item | Resolution |
|---|---|
| Reading gap | Read ACCOUNTING-MODEL, DECISIONS D-27 to D-36 and D-74 to D-83, spec Parts 10, 11, 12, 33, 34, SCHEMA §5 (part), LEDGER-LIMITATIONS 21 to 25 and the hand-over note. **Not read in full: Reviews 2, 4, 13, 14, RLS-POLICIES §9, OQ-27 and OQ-28** (stated in STATUS). |
| 1 account codes | Done: free-code scan under an advisory lock, ranges per kind; concurrent first postings tested over HTTP (D-86). |
| 2 freeze type/currency | Done (`bank_account_freeze`, composite FK). |
| 3 nl_workflow access | Done: read policies, column grants; `stamp_actor` and `audit_row` now use the announced actor (D-96). |
| 4 line tables | Done: lines only through `save_*_draft`, parent-draft guard trigger, `row_version` checked under lock. |
| 5 time billing | Done: link table (D-92), concurrent test. |
| 6 verifiers per account class | Done (D-85 verifiers); strengthened in Review 16/17 fixes. |
| 7 one event per row | Done: every allocation, application, payment is its own source row; invoice locks taken in id order. |
| 8 split rounding | Done in `packages/domain` (`splitExpense`, `computeDocument`); the three-treatment test is pgTAP 101 section 3. |
| 9 read models | Done: security_invoker views derived from source rows, reconciled by tests (D-94). |
| 10 freeze at issue | Done: `issued_snapshot` on the invoice. |
| 11 gst_hst_period_id | Left null; LEDGER-LIMITATIONS 28. |
| 12 rates and GIFI | Rates and codes labelled `model_extracted` (D-90); GIFI not applied (Review 16). Not read from the PDF. |
| Process: build in prompt order | **Not followed**: expenses and loans were built before group 1 was finished. Group 1 was completed afterwards (opening balances, adjustments); GIFI and chart screens were not. |


## Review 16 — Phase 4 posting rules and workflow code review (2026-11-14)

**Verdict:** the schema, guards and reconciliation tests are in good shape. Fix items 1–6 before any API code, because each changes the contract or the books.

**Blocking**

1. **Lines built in SQL (D-85).** The phase prompt asks for one pure builder per rule in `packages/domain/accounting`, and ACCOUNTING-MODEL principle 3 says the same. A decision record can't override that.
   - Move line construction to the domain builders and pass `p_lines`. Your verifiers stay as they are, and voids keep `ledger.reversal_lines`.
   - This is cheapest now, before the API exists.
   - If you would rather keep SQL, ask the session that started you now, in one question.

2. **The expense verifier trusts the split.**
   - A meal with `itc_eligible_percentage` 50 and `itc_amount` equal to the full tax posts today. Tie `itc_amount` to tax × ITC % × business use, and bound `personal_amount` against the business-use percentage within a cent.
   - R6 is missing a rule: under Quick Method at the expense date, ITC on an operating expense is zero.
   - `corporation_bears_review` with a personal share must carry a review flag (§3.2).

3. **Credit note tax uses the wrong date.** Rate and registration are looked up at the credit note's date, so a Nova Scotia invoice from March 2025 cannot be credited in April at its own 15%. Look both up at the original invoice's issue date, and refuse a credit note dated before its invoice.

4. **GIFI.** The prompt says unverified accounts stay unmapped, but `apply_gifi_defaults` writes summariser-extracted codes onto accounts. Several mappings are also your own judgment (business fees to 8871, vehicle loan interest to 9281). Keep `ref.gifi_codes`, drop the write to `ledger.accounts`, and restore the 083 assertion you changed. The alternative is to verify against the PDF.

5. **Foreign currency.** The prompt keeps foreign-currency documents with a user-entered rate and realized FX. D-91 is therefore "not built", and STATUS must say so in those words. Meanwhile a USD bank account can receive CAD postings, so refuse non-CAD accounts in `ensure_record_account`.

6. **Group 1 is unfinished.** Opening-balance posting (including the shareholder-loan balance and opening receivables) and `post_adjustment` come before groups 3 and 4 in the prompt. Build them before the API.

**Cheap hardening**
- Invoice lines can credit `quick_method_income`, and an expense category can map to `benefit_review` or `salaries`. Restrict invoice lines to `revenue_services`, `other_income` and user-created revenue accounts, and categories to non-system expense accounts.
- Posted payments, allocations, bill payments, other income, transfers and loan transactions are mutable and deletable by `nl_workflow`. Freeze them once `entry_id` is set and revoke DELETE.
- `ensure_record_account` takes the corporation advisory lock on every posting. Check for the account first and lock only when creating.
- Transfers are gated by `invoice.write`. Check whether `bank_account.write` fits the matrix better.

**Tests still missing**
- Every read so far ran as the test superuser. Add `authenticated` asserts for each new table and view: another workspace sees nothing, and a Viewer sees invoices but not the loan statement.
- No test shows a verifier refusing anything, and `allocate_payment` and `apply_credit_note` are never called.
- One combined reconciliation of A/R, A/P, unapplied receipts, customer credits and GST/HST net against their sub-ledgers.
- The Node concurrency tests: two issues at once, one time entry into two drafts, and two first postings choosing account codes.

**Process**
- Write D-84 onward and Reviews 15 and 16 now. The SQL already cites decision numbers that don't exist.
- Disclose in STATUS that `stamp_actor` and `audit_row` were replaced and that 080 and 083 were edited.
- Still unread from the task's list: Reviews 2, 4, 13 and 14, RLS-POLICIES §9, OQ-27 and OQ-28.
- Add no new tables until groups 1–4 are vertical (domain, validation, API, UI, e2e). Build vehicles only if that fits; otherwise stop at that boundary and say so.

**Resolutions (Phase 4 session):**

| Item | Resolution |
|---|---|
| 1 lines built in SQL | **NOT resolved.** Recorded as D-85, flagged for the owner. The advice (domain builders passing `p_lines`) was not followed and the question to the session that started this one was not sent. |
| 2 expense verifier | Fixed: ITC recomputed (tax x ITC % x business use, within a cent), personal share bound, Quick Method rule, review flag for `corporation_bears_review`. Review 17 found the unregistered case still broken (fixed there). |
| 3 credit note tax date | Fixed (D-88). |
| 4 GIFI | Fixed: no write to accounts; 083 assertion restored (D-90). |
| 5 foreign currency | D-91 says "not built"; non-CAD accounts refused. |
| 6 group 1 | Built: `post_opening_balances`, `post_adjustment` (D-97). Chart customisation exists as workflows and API, no screen; GIFI unmapped. |
| Cheap hardening | Done: restricted revenue and category accounts, freeze of posted rows, lock only when creating, transfers aligned with `bank_account.write` in Review 17. |
| Missing tests | Added: authenticated RLS (pgTAP 102), verifier refusals, allocation and credit application, combined reconciliation, concurrency (HTTP). |
| Process | D-84 onward and these reviews written; artefact changes disclosed (D-96). |


## Review 17 — Phase 4 completion check (2026-11-14)

**Verdict:** not complete, so don't report it as complete. Fix the six defects below before pushing (all small), then report Phase 4 as partly built.

**Defects**
1. **Unregistered corporations are broken and untested.** Every fixture registers for GST/HST.
   - `assert_expense_totals` expects the full ITC unless Quick Method applies, so an expense with tax on the receipt can never post. This is the Quick Method bug again; expected ITC is zero when `registered_on` is false.
   - The unbilled-time route hard-codes `gst_hst`, so it always fails for them. Use `none` when unregistered at the issue date.
   - Add an unregistered corporation to pgTAP and the API test.
2. **Dates are UTC.** `today()` and the duplicate route use `toISOString()`. Your e2e ran at 23:35 on Nov 14 and the expense row reads 2026-11-15. Use the corporation's timezone, and give the draft editor an issue-date field.
3. **Payment dialog.** Entering 0 in "Apply to this invoice" allocates the full amount; the hint says the opposite.
4. **Transfers.** The route checks `bank_account.write` but `record_bank_transfer` gates on `invoice.write`. Align them and test with the Accountant and the Bookkeeper.
5. **Verifier "no other account" counts.** `system_key in (...)` and `<>` return null for accounts without a system key (every category and user account), so those lines are never counted. Wrap them in `coalesce`; D-85 leans on these verifiers.
6. **pgTAP 100 and 101 count journal entries with no corporation filter.** Run `pnpm test:db` now without a reset. Phase 2b recorded the suite passing on a used database.

**Checks still missing**
- ITC receivable (ledger) = Σ ITC on posted expenses. The prompt's reconciliation says "minus eligible credits".
- Void refused when the invoice's month is locked; a payment against a locked-month invoice succeeds.
- Handlers no test has run: allocations, credit-note apply, receipts, opening-balances post, accounts PUT, categories PUT, expenses PUT and DELETE, credit-notes by id. Check whether Phase 3's every-handler tenant test is glob-driven.
- Look at the pages (CLAUDE.md §9.6): the draft line editor at 390 px, both themes, and open the PDF once. Mobile axe covered the list pages only.
- Read the e2e log's exit line before quoting a count.

**Claims you can't make**
- **D-85 is still open.** I still hold it, and the question was never sent. It no longer blocks the report, but it does block "complete". Put it first under owner decisions.
- **Exit criteria are unmet:**
  - no CI run yet;
  - ACCOUNTING-MODEL not updated;
  - group 5, foreign currency, recurring drafts and golden-file rule tests not built.
- **Draft invoices charge tax from a `model_extracted` rate with no notice.** Show the province, rate and status beside the GST/HST total.

**Write-up**
- **FABLE-REVIEWS:** three reviews (15 design, 16 posting rules, 17 this one), verbatim as the file requires.
  - D-88 and D-90 cite Review 15 for Review 16 items.
  - Mark as unresolved: D-85, the reading list (Reviews 2, 4, 13, 14, RLS §9), and building out of prompt order.
- **STATUS:** "partly built", sitting on the unmerged 2b and 3 branches, with the artefact changes disclosed.
- **Other docs:** ACCOUNTING-MODEL as-built, RLS-POLICIES §10, the hand-over note, and LEDGER-LIMITATIONS. D-97 cites a limit 26 that doesn't exist, and null `gst_hst_period_id` needs an entry.
- **CPA list**, at least:
  - credit-note tax at the invoice date;
  - place of supply taken as the client's province, with `is_non_resident` ignored;
  - meals 50%;
  - the Quick Method ITC rule;
  - personal-share treatments;
  - opening GST receivable posted to `itc_receivable`;
  - opening receivables without invoices.
- **Push** `phase-4-invoicing` with no PR, and record the run id and its result. Then advance the task list (it still shows step 1) and call wrap-up.

**Resolutions (Phase 4 session):**

| Item | Resolution |
|---|---|
| 1 unregistered corporations | Fixed in SQL (`assert_expense_totals`), in the unbilled-time route; pgTAP 101 section 13 and an API test with an unregistered corporation. |
| 2 UTC dates | Fixed: `todayIn(timezone)` in the pages, corporation timezone in the duplicate route, issue-date field on the draft. |
| 3 payment dialog | Fixed: 0 allocates nothing. |
| 4 transfers | Fixed: workflow gates on `bank_account.write`; tested with Bookkeeper (refused) and Accountant. |
| 5 verifier null counts | Fixed with `coalesce(a.system_key, '')`. |
| 6 pgTAP on a used database | Fixed (corporation filters); run on the database after the integration and e2e runs: see STATUS. |
| Missing checks | Added: ITC receivable reconciliation, locked-month void and payment, the previously untested handlers, an unregistered corporation. Pages viewed: the mobile draft editor (dark) and the PDF in Chromium's viewer; the mobile draft editor was clipped and was fixed (inputs have minimum widths, the table scrolls). The stale banner "Invoices, expenses and the ledger are not built yet" was found by looking and replaced. The light-mode and desktop screenshots were not individually viewed. |
| Claims | D-85 is first under owner decisions. Exit criteria are NOT met (no CI at this point, group 5 not built, golden-file posting-rule tests are pgTAP rather than domain files). |
| Draft tax notice | Added to the draft editor. |

*Note on Reviews 15 to 17: the advisor replies above were copied from the session transcript; the Markdown layout was tidied and a few words in Review 15 item 'Process' were joined from the reply's last two bullets, so they are verbatim in content but not byte-for-byte.*

## Review 18 — NOT HELD (2026-11-15)
Final review of the post-D-99 round (accounting setup page, adjusting entry page, opening-balance posting button, bulk categorization, D-100) was requested before declaring the round done. The advisor call returned "temporarily overloaded". **No Fable review of this round exists.** D-99 (mileage, recurring drafts) and D-100 are therefore both unreviewed; both are listed as such in STATUS. This is not a Fable review and must not be cited as one.

## Review 19 — design consult only (2026-11-15)
Asked before the receivable-exits work. Advice taken: split the list (employees, `gst_hst_period_id`, cash-basis, GIFI and bank reconciliation are blocked by prerequisites or rules, not effort); build void, write-off, refund in that order and push each; new migration must widen `allowed_kinds` and replace `verify_payment`; void must drop out of all four balance consumers and require open periods; a write-off needs sub-ledger rows feeding the same balance, must not show as paid, is always review-required with no GST adjustment; a refund needs an accounting rule first and caps at unapplied under a lock; pgTAP reconciliation after each flow, replay, locked period, cross-tenant, catalog count; FX last and as its own decision. Followed, except: void, write-off and refund went in one backend commit; the owner was not asked the batched question about the blocked items before work (it is asked in the hand-off). **This is not a review of the code.** The completion review is recorded below.

### Review 19b — completion consult (2026-11-15) and resolution
Findings: (1) a second write-off on the same screen reused its request id and would be dropped as a replay: **fixed** (new id each time the dialog opens), e2e makes two write-offs in a row; (2) a credit note on a written-off invoice could create refundable cash: **fixed** by a rule and migration `20261118100200`, pgTAP case added; (3) the credit-note refund path had no successful test: **added**, with a non-zero customer-credits reconciliation; (4) STATUS evidence did not match what was run: **rerun on the final code and rewritten**; (5) lint warning: an unused import left from the mileage round, **removed**. Stated, not blocking: write-off review has no screen (API only); Credit notes and the write-off dialog were not viewed by eye; FX not started. This was a consult on the transcript, not a re-review of the final diff.

## Review 20 — Phase 5 design consult, before the schema and posting rules (2026-11-15)
Asked after reading the spec parts, the prompt, the calculation boundaries and the existing workflow code, and before any Phase 5 migration. **A design consult, not a code review.** Findings and resolutions:
1. *Quick Method must not post from unverified rule rows* (CALCULATION-BOUNDARIES §1 ship gate B). **Taken:** the calculation exists and is tested from versioned rows, is shown only as a labelled estimate, and the filing posts the remittance the person enters from their return (D-109).
2. *The attribution trigger* needs: coverage of every tax-coded line (not only the two tax accounts), a single writer that ignores caller values (a reversal copies `gst_hst_period_id`), a definition for lines with no stamp, a share-lock on the period row with a defined lock order, and exclusion of filing entries plus a derived late-correction flag. **Taken** (D-107); the lock was later found to be wrong in one detail (Review 20b item 1).
3. *Filing edge cases:* unlock-post-relock for a locked month instead of refusing; a nil return files with no entry; a refund flips sides; months that do not nest inside a period. **Taken** (D-108), pgTAP for each.
4. *Payroll:* other deductions are not CRA money (send them where employer benefits go); key remittance owed, due dates and year-to-date on the payment date. **Taken** (D-105).
5. *Scope:* R7b and employee mileage are follow-ups; bank reconciliation is "not available", not a number; lock, unlock and relock had workflows but no routes and no screen (built, with role and tenant tests); reuse `private.gst_period_start` (no TypeScript twin); restricted amounts come through the source expenses. **Taken.**
6. *Process:* a green baseline first (1077 assertions, done); build GST/HST first; push after each slice; record this as a design consult. **Taken.**

## Review 20b — GST/HST model and worksheet logic, before the UI (2026-11-15)
Asked after the GST/HST, payroll and dividend migrations, the domain code, the routes and the pgTAP and handler tests existed, and **before any screen was built** (the prompt's checkpoint). Seen by the reviewer: the transcript of the code as written, not a re-read of the final files. Findings and resolutions:
1. *Attribution race:* the status was read before the lock was taken, so a late correction that waited behind a filing could still stamp the filed period. **Fixed:** one `SELECT … FOR SHARE` reads status and takes the lock; a parallel race test (six corrections against the filing of the next period, three consecutive runs) asserts the filed return never moves.
2. *A hole:* a filed period with no open successor left the line unstamped and the by-date fallback put it in the filed period. **Fixed:** the posting is refused with a plain message.
3. *Floating point in a posting path:* the worksheet figures went through JavaScript numbers. **Fixed:** the ledger returns text, normalised with Money; the payroll and advisory sums use Money.
4. *The unlocked month that straddles the period end stayed unlocked after filing.* **Fixed:** the month that was unlocked is relocked.
5. *`pickRate` was not on the production path.* **Fixed:** `taxContext` calls it.
6. *A filed period recomputed live with today's rules.* **Fixed:** the stored snapshot is served, with a flag if the ledger no longer agrees.
7. *The payment cap refused what was actually paid.* **Fixed:** a warning, not a refusal (D-110); `prior_balance` kind added. The Quick "remittance from your return" wording stays ambiguous: **not resolved**, on the CPA list.
8. *Generation ran back to the registration date (years of "not filed").* **Fixed:** clipped at the first fiscal year. *Registration changes left stale open periods.* **Fixed:** reconciliation at COMMIT, with a test (including that a period with activity blocks the change).
9. Tests asked for and added: the race, the replay after the lock, the Quick columns (including the Nova Scotia switch on 2025-04-01). Still not tested: a partial first period when the registration starts mid-year across a frequency change; hosted Supabase.

## Review 21 — where a tax figure is shown (2026-11-15)
Asked after every Phase 5 screen existed. Seen: the screen source code in the transcript, **not rendered pages**. Findings and resolutions: (1) the Quick remittance field was pre-filled with the estimate: **not pre-filled now**, the estimate sits beside it and a difference is allowed; (2) a filed Quick period showed the estimate as its net tax: **the recorded net tax leads**, labelled as recorded, and the notice reads "Estimate when filed"; (3) the year-end GST/HST item could be green when periods were never created: **uncreated periods are counted** and the label is "Nothing found"; (4) payroll remittance due dates fell back to the regular schedule with no remitter type: **no due date without one**; (5) hardcoded 1%, $30,000 and 50% in screen text: **removed**; (6) the estimate block did not show a rule's identity or effective date and was collapsed: **shown, open on the worksheet**; (7) employer EI and CPP ratio warnings carried no source and fired for Quebec: **labelled with year and verification, suppressed for Quebec with a message**; (8) the Quick Method limit advisory showed to regular-method corporations: **Quick only**; (9) "that you can claim" asserted eligibility: **"recorded as input tax credits"**. Also found: the Accountant's "Pay profile and EI" button called a write-only route (403) and the profile dialog reset a recorded EI decision: **an EI review screen for the Accountant and a prefilled profile**. **Not audited: the Phase 4 screens** (invoice editor and PDF, expenses, mileage, receipts) show tax amounts and rates; they were not reviewed in this phase. Tests added: the Quick estimate is not pre-filled and the recorded figure leads once filed (Playwright, both themes, mobile and desktop axe).

## Review 22 — completion consult (2026-11-15) and resolution
A consult on the transcript, **not a re-read of the final files**. Findings and resolutions: (1) **period guards watched `status`**, so a locked month would have stranded an approved run or a declared dividend: **fixed** (D-114), pgTAP both ways; (2) **the profile and EI dialogs could prefill from the previous employee** and Save would write it: **fixed** (keyed on the employee and on the response being current, submit blocked while loading); (3) STATUS held placeholders and a CI section that did not exist: **rewritten from the final run**; (4) CI runs had all been cancelled by the next push: **pushed once**, run id in STATUS; (5) Review 20b claimed a replay-after-lock test: **it was sequential**; a parallel same-request test (three at once) is now added and the record above stands corrected; (6) nine handlers were missing from the tenant loop: **added**; (7) CALCULATION-BOUNDARIES §6 requires a Quick Method flag and none exists, and my earlier advice that no owner question was needed was **wrong**: **put to the owner (D-115)**. Stated or fixed, not blocking: payroll reversal after a remittance (dialog now says so); opening GST/HST balances (limitation 37); the PSB advisory showed a Viewer an employee count (**removed for roles without payroll.read**); due dates show no rule version or calculation date (**not fixed**); the D-110 account name (fixed); rate-change test is at lookup level only (**stated**); Quick Method columns 1, 3 and 4 now have estimate tests.

## Review 23 — Phase 6 first slice (2026-11-17)
A read-only review of the diff against the Phase 5 merge by a Fable-model reviewer; nothing was executed by the reviewer. Verdict: **changes required**, two blockers. Resolutions: (B1) **P&L double-counted a reopened year** because only `kind = 'closing'` was excluded and the reopen posts a `reversal` for the same source: **fixed**, excluded by `source_type = 'fiscal_year_closing'`; new pgTAP 114 closes, reopens and re-closes and checks the movement stays at 1000. (B2) **General-ledger CSV dropped lines past 2,000 with no notice:** **fixed**, the export is refused with a plain message (no partial file); a handler test for it is not written. High: (H2) dashboard period label overwritten by today: **fixed**, with a unit test; (H3) shareholder loans netted across shareholders: **fixed**, each account judged separately, with a unit test; (H1) server UTC date instead of the corporation's timezone: **not fixed**, recorded in STATUS. Medium: (M3) the audit row was written before validation: **fixed** (the report is built first, still before the file is sent; the account id is still not in the audit detail); (M1) receivables not reconciled to the AR account, (M2) open-invoice read capped silently, (M4) docs: M4 done here, the others **not fixed**, recorded in STATUS. Accessibility and test-gap items are listed in STATUS as open. The screens have still not been opened in a browser.

## Review 23b — Phase 6 re-review by Opus 5.5 (2026-11-17)
**Opus 5.5 stood in for Fable 5.2.** The owner changed the advisor to Opus 5.5 for the rest of the project because Fable 5.2 stopped accepting requests (a usage limit, then a credits requirement) during the re-review. Review 23 itself was done by Fable 5.2. This re-review was read-only and nothing was run; the B1 and B2 fixes were checked by Opus, not by Fable. Verdict: **approve as a partial first slice**, no code blockers. Checked: the SQL filter now excludes the year-end source, no other path sums closing or reversal entries into profit and loss, pgTAP 114 fails without the fix, the export builds the report before writing the audit row so a refusal leaves none, and no regressions from the `buildDashboard` signature. Non-blocking, recorded in STATUS: the AR aging CSV and dashboard receivables drop open invoices past 1,000 rows without a notice; the general-ledger refusal message is not shown to the user; the dashboard shareholder-loan card shows a netted figure; timezone (H1) still open. The documentation corrections this review required are in the same commit.

