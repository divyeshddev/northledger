# PHASE 2b — LEDGER PRIMITIVES (DATABASE ONLY, NO SCREENS)

Paste into a new Claude Code session. Requires: Phase 2a complete **and approved by the owner**.

---

Read `CLAUDE.md`, `docs/implementation/STATUS.md`, `docs/implementation/ROADMAP.md` (Phase 2b row), `docs/architecture/FABLE-REVIEWS.md` (Reviews 2 and 4, including all resolutions), `docs/financial-model/ACCOUNTING-MODEL.md` in full, `docs/database/SCHEMA.md` (sections 1, 1.1, 6, 7, 10) and `docs/security/RLS-POLICIES.md` section 1.

This phase builds the **foundation that every financial workflow will post through**, and proves it. It contains **no user interface and no business workflow** (no invoices, expenses, payroll). Correctness and provability matter more than speed.

## Build

- `ledger` schema (not exposed): `accounts` (with `system_key`, `allow_manual_posting`, `gifi_code` columns; GIFI values stay empty until verified in Phase 4), `fiscal_years` (`open`/`closed` only), `fiscal_periods` (months), `period_lock_events` (append-only, with a trial-balance snapshot per lock), `journal_entries` and `journal_lines` with the keys and uniques in `SCHEMA.md` §6 (partition-ready, `PRIMARY KEY (corporation_id, id)`, `gst_hst_period_id` on tax-coded lines, `rule_code`/`rule_version`).
- `ledger.post_entry` exactly as specified in `ACCOUNTING-MODEL.md` §5: idempotency with `payload_hash`, period lookup and `FOR SHARE` lock, account/tenant validation, per-source-type control-total verifier registry (empty registry plus the test that every registered `source_type` has a verifier), date and fiscal-year checks, balance assertion in-function and a deferred constraint trigger on `journal_entries`. **No exception for any entry kind: nothing posts into a locked period.**
- Immutability triggers (no update, delete or truncate on ledger tables). `REVOKE` of all DML from `anon`, `authenticated` and `service_role`; `post_entry` reachable only through `workflow.*` definer functions that only `service_role` can execute.
- The `workflow` schema skeleton: the actor model (`private.current_actor()`, `p_actor_user_id`), the shared write-gate predicate, one worked example workflow used only by tests, and lock / unlock / relock / `close_fiscal_year` / reopen-latest-year workflows with lock events.
- The reusable period-guard trigger function for dated source tables (scoped to user-editable columns; takes the same period-row lock as `post_entry`).
- A function that seeds the default chart of accounts (system accounts and `system_key`s from `ACCOUNTING-MODEL.md` §2) for a new corporation, and generates fiscal years and monthly periods.

## Tests (mandatory)

pgTAP and a Node concurrency test:

- Every posted entry balances; an unbalanced payload persists nothing.
- Ledger rows cannot be updated, deleted or truncated by any role; no role can insert directly.
- The same idempotency key posts once (50 parallel calls); a different payload with the same key is rejected; a legitimate repeat on its own source row posts.
- Nothing posts into a locked period; a post racing `lock_period` never lands in a locked period; unlock then post then relock works and writes lock events with snapshots.
- `close_fiscal_year` posts its closing entry by unlocking, posting and relocking in one transaction; reopening reverses it; `post_entry` itself has no exception.
- Accounts with `allow_manual_posting = false` refuse free-form entries; shareholder-loan lines require `shareholder_id`.
- Ledger tables are tenant-isolated for every role (two workspaces, two corporations); views are `security_invoker`.
- Catalog tests: every table has RLS; function grants are in the allowlist; no actor-parameter function is callable by `authenticated`.
- The trial balance sums to zero after a scripted sequence of test entries.

## Advisor checkpoints

- Fable reviews the ledger migrations, `post_entry` and the guard triggers before the tests are run.
- Fable reviews the test results and looks for untested bypass paths (direct DML, definer functions, role switching, trigger disabling) before the phase is declared complete.

## Exit criteria

- All tests above pass in CI.
- `ACCOUNTING-MODEL.md` §4 and §5 and `SCHEMA.md` §6 match what was built.
- A short list of known ledger limitations exists.

## Finish — OWNER STOP GATE

Update `STATUS.md` and `DECISIONS.md`. Give me a hand-off report: invariants proven, concurrency results, what Fable found and how you resolved it, what is still untested. **Stop and wait for my approval before Phase 3.**
