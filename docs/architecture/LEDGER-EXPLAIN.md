# NorthLedger — Ledger EXPLAIN evidence (Phase 2b; closes the ledger half of DECISIONS D-51)

Reproduce with `scripts/bench/ledger-explain.sql` (local development database only; the script refuses to run without explicit confirmation). Full raw output of the run below is in the session notes folder, not in the repository.

**Setup:** PostgreSQL 17.11 (Supabase local, Docker VM), one workspace with **60 corporations**, each with the provisioned chart (38 accounts) and two fiscal years; **1,200,109 entries and 2,400,218 lines** loaded as the migration role with triggers off, then `VACUUM ANALYZE`. `journal_lines` total size 885 MB, `journal_entries` 840 MB. Queries run as a real `authenticated` Owner of all 60 corporations (claims set, RLS on); write path as `nl_workflow`. Single run on a warm local machine: indicative, not a benchmark.

| # | Query | Plan | Execution |
|---|---|---|---|
| Q1 | trial balance of one corporation for a fiscal year (40,000 lines grouped by account) | Index Only Scan `journal_lines_account_date_idx`, `Index Cond: corporation_id = ANY(InitPlan) AND corporation_id = <id> AND entry_date range`, Heap Fetches 0 | 9.8–12.8 ms |
| Q2 | general ledger of one account, newest 100 lines in the year | Index Scan Backward on the same index, Limit | 1.1 ms |
| Q3 | `ledger.trial_balance` view for one corporation, all time (40,000 lines, 38 accounts) | Nested loop: bitmap scan of accounts, 38 index-only scans of lines | 16–18 ms |
| Q4 | no corporation predicate at all (policy only): count over everything the Owner may read (2.4 M lines) | Index Only Scan `journal_lines_pkey` with the policy array as the index condition | 339–347 ms (linear in what the user may read, as expected) |
| Q5 | a corporation id the caller does not hold (a constant) | Index Only Scan, `Index Cond` includes both predicates, 0 rows | 0.9 ms |
| Q6 | entries of one period (1,644 entries) | Index Scan `journal_entries_period_idx` | 1.4 ms |
| W1 | `post_entry` × 300 against the loaded ledger (two-line manual entries, checks, insert, assertions) | not an EXPLAIN: loop timing | **0.37–0.48 ms per call** (the deferred balance check runs at COMMIT and is not included in this figure) |
| W2 | `ledger.period_snapshot` (the lock event's trial balance) for one period | function | 5.8–6.6 ms |
| W3 | `ledger.closing_lines` (year-end close computation) for a fiscal year | function | 3.8–4.0 ms |

**What this shows**

- The policy shape `corporation_id = any (((select private.corporations_with('report.read')))::uuid[])` produces **one InitPlan** (about 0.7–0.9 ms with 60 corporations, 245 buffer hits) and an **index condition on the leading column** together with the query's own corporation predicate. A caller who holds none of a corporation's rows gets an index probe, not a scan (Q5).
- The only slow shape is the one with no corporation predicate (Q4); the application always sends one, and the cost is proportional to what the caller may read.
- A first version of Q5 used `gen_random_uuid()` as the predicate, which is volatile and defeated the index (1.2 s, full filter). A constant is the real shape; the lesson is that report code must pass the corporation id as a parameter, never compute it per row.

**Not covered:** 10^8 rows (the extrapolation in SCHEMA §8 stands; nothing here contradicts it), hash partitioning, a user in many workspaces, concurrent load, hosted hardware. See LEDGER-LIMITATIONS 19.
