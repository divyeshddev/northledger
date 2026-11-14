# NorthLedger — Status

**Last updated:** 2026-11-13 · **Phase:** 0 (Architecture and Fable review) · **State:** Phase 0 **approved by the owner** (stop gate 1 cleared, 2026-11-13). Documents were reconciled with three Fable reviews. **Phase 1 has not started**: it begins in a new session with `prompts/01-foundation.md`; all questions blocking Phase 1 are answered; Phase 1 is ready to start in a new session. Decisions and questions marked Open in DECISIONS.md and OPEN-QUESTIONS.md remain unresolved; approval did not answer them.

## Owner decisions since approval (2026-11-13)

- **Repository:** local git on `main` + private GitHub repo `divyeshddev/northledger` (created at your request). Commits so far: Phase 0 baseline; owner-decision record; Review 4 reconciliation. Branch per phase from here.
- **OQ-1** Canada region; free plan "wherever possible" (caveat: backups/PITR documented for Pro+ only; production plan decided before launch). **OQ-4/OQ-5** Sentry and Resend in the US (disclosed). **OQ-8** no CPA yet (gated features stay recordkeeping-only). **OQ-12** home hard drive backup now, NAS later. **OQ-23** no new Accountant powers; add a "you are responsible for your filings; consult a certified CPA; NorthLedger facilitates and does not replace one" notice.
- **OQ-6** period locks: **unlock and relock**, no adjustment period (D-7). Unlocking never un-files a GST/HST return (Review 4 C1; **owner accepted, OQ-24**).
- **OQ-13** Phase 2 is **split into 2a (security/tenancy, owner gate) and 2b (ledger primitives, owner gate)**. `prompts/02` and `prompts/04` still describe the old plan; they are yours and were not edited (OQ-25). **A fresh session must follow the split in ROADMAP.md, not the old prompt, until you answer OQ-25.**
- **OQ-21** postponed: foreign-currency screens, asset-sale postings. Kept: cash-basis P&L (gated on CPA), unpaid supplier bills, loan and corporate-tax-instalment screens (D-34).

- **OQ-15** Phase 1 tool installs approved (Node ≥ 22.13 pinned after checking LTS, pnpm via corepack, Supabase CLI, Playwright browsers, Expo CLI); nothing installed yet. **OQ-25** done: `prompts/02` = Phase 2a, new `prompts/02b-ledger-primitives.md`, `prompts/04` updated (ledger core now exists from 2b; D-34 scope). **OQ-26** done (home-drive backup on the lawyer-review list).

## Done in this session

- Read `CLAUDE.md`, the full `docs/PRODUCT-SPEC.md`, `README-START-HERE.md`, the phase prompt and all three agent definitions.
- Proved the advisor mechanism responds (FABLE-REVIEWS.md Review 0). Model identity comes from `.claude/settings.json` (`advisorModel: claude-fable-5-2`), not from independent proof.
- Verified current documentation through the read-only `docs` agent (five batches) and curled every canada.ca URL in `CRA-REFERENCES.md` section A on 2026-11-13: all return HTTP 200 **except three of the spec's own Part 23 links, which return 404** (stale; replacements not yet located). Page text was summarised by the fetch tool, so figures are labelled "model-extracted" and need a human re-read.
- Wrote ARCHITECTURE, SCHEMA (with ERD), TENANT-ISOLATION, RLS-POLICIES (with permission matrix), ACCOUNTING-MODEL, CRA-REFERENCES, CALCULATION-BOUNDARIES, DESIGN-SYSTEM, MOBILE-STRATEGY, ROADMAP, DECISIONS, OPEN-QUESTIONS, FABLE-REVIEWS.
- Fable Review 1 (1 Critical, 8 High, 11 Medium, 3 Low), Review 2 (1 Critical, 7 High, 12 Medium, 4 Low) and a completion check (Review 3: 13 blocking/fix-now items) recorded verbatim; every finding adopted and resolved in the documents (resolution tables in FABLE-REVIEWS.md). Nothing was rejected, so no second-look call was needed. **The edits made after Review 3 were not re-reviewed by the advisor.**
- Spot-checked versions with read-only `npm view` (next 16.4.6, @supabase/ssr 0.12.7, expo 58.0.25, react-native 0.88.1, turbo 2.11.11).

## Not done / not verified

- **No application code, migrations, packages, accounts or cloud resources exist, by design.**
- **Nothing has been run against a database.** Every RLS, performance, partitioning, ownership/BYPASSRLS, `auth.uid()`-under-secret-key, storage signed-upload, exposed-schema and `EXPLAIN` statement is a design claim. They are named Phase 2 spikes and exit criteria.
- Tax and CRA figures are not human-verified; no CPA has reviewed any treatment (OPEN-QUESTIONS OQ-8, OQ-22).
- Fable's reviews saw only the transcript text; its "verify" items were checked against official docs where possible (results recorded in the resolutions), the rest remain open spikes.
- Owner decisions outstanding: OPEN-QUESTIONS OQ-1 to OQ-23.

## Known defects / caveats

- The folder is **not a git repository** (no branches, no CI). Raised as OQ-2; nothing was initialised or committed.
- **No verification commands exist yet** (CLAUDE.md §9: type check, lint, tests, build) because no code exists; they will be recorded in `README.md` in Phase 1.
- Local toolchain: Node v26.7.0, npm 11.19.0, Docker present; pnpm, Supabase CLI and psql are not installed and were not installed.
- Several subagent reports quoted web-page text instructing agents to send feedback to a vendor; it was ignored and nothing was sent.
- `CRA-REFERENCES.md` marks the Quick Method rate table, GIFI codes and payroll maximums as model-extracted; the 2027 CPP row looked inconsistent.

## Next step

Owner reads ARCHITECTURE, SCHEMA (ERD), FABLE-REVIEWS, OPEN-QUESTIONS and either approves, requests changes, or answers questions. Phase 1 starts only after approval and a decision on tool installs (OQ-15) and the git repository (OQ-2).
