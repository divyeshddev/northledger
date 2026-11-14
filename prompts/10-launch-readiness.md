# PHASE 10 — LAUNCH READINESS

Paste into a new Claude Code session. Run this before the first paying customer. It can be run after Phase 7 for a web-only launch, and again after Phase 9 for the apps.

---

Read `CLAUDE.md`, `STATUS.md` and every file under `docs/`. From `docs/PRODUCT-SPEC.md` read Parts 22, 26, 27, 28 and 38.

## Goal

An honest answer to one question: is NorthLedger safe to put in front of paying customers, and if not, what exactly is missing?

## Do

**Verification, with evidence**

- Run the full test suite and report results. Do not summarize failures away.
- Re-run the Phase 2 cross-tenant suite against the staging environment, not only locally.
- Walk every item in the Part 27 acceptance criteria and mark each as met, not met or partly met, with a pointer to the evidence.
- Search the codebase for: disabled RLS, service-role usage outside the server, TODO and FIXME markers, hardcoded figures, hardcoded tax rates, buttons without handlers, floating-point money arithmetic.
- Dependency audit for known vulnerabilities and unmaintained packages.

**Environments and deployment**

- Separate local, staging and production. Production database in a Canadian region.
- Migrations applied and verified on staging. A rollback approach documented.
- Authentication URLs, email domain, security headers and CSP verified in the deployed environment.
- Error monitoring and uptime alerts verified by triggering a test error.

**Backup and recovery**

- Perform an actual restore of the staging database from a backup and of a sample of stored files. Record the steps and the time it took. If you cannot perform it, say so. Do not describe recovery as verified.

**Security review**

- Ask Fable for an adversarial review of the deployed staging system: tenant isolation, authorization, file access, webhooks, invitations, support access, exports, rate limits.
- Fix Critical and High findings. List the rest.

**Operational documents**

- `docs/operations/RUNBOOK.md`: deploy, roll back, restore, rotate keys, handle a failed job.
- `docs/operations/INCIDENT-RESPONSE.md`: including the steps for a privacy breach.
- `docs/operations/SUPPORT.md`: how support access works and how to answer common requests (export, deletion, correction).
- `docs/legal/LEGAL-REVIEW-CHECKLIST.md`: what a lawyer must review (Terms, Privacy Policy, disclaimers, data-processing terms with vendors, anti-spam consent).
- `docs/financial-model/CPA-REVIEW-CHECKLIST.md`: every accounting treatment and tax calculation for a CPA to confirm, with its current verification status.

**Beta plan**

- A short plan for a closed beta with a handful of real contractors and at least one accountant: what to watch, how feedback is collected, what must be true before charging.

## Finish — OWNER STOP GATE

Produce `docs/implementation/LAUNCH-READINESS-REPORT.md` with three lists:

1. **Blocking:** must be fixed before any real customer data.
2. **Before charging:** must be done before the first paid subscription.
3. **Can follow:** acceptable to do after launch.

Include the things only the owner can do: legal review, CPA review, insurance, business registrations, store accounts. Be direct about what is not ready. Stop.
