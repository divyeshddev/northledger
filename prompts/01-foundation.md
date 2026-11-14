# PHASE 1 — FOUNDATION

Paste into a new Claude Code session. Requires: Phase 0 approved by the owner.

---

Read `CLAUDE.md`, `docs/implementation/STATUS.md`, `docs/architecture/ARCHITECTURE.md` and `docs/design/DESIGN-SYSTEM.md`. From `docs/PRODUCT-SPEC.md` read Parts 5, 19, 20 and 24.

## Goal

A running, deployable skeleton with the real brand and design system, and no financial features yet.

## Build

- The monorepo exactly as approved in Phase 0: `apps/web`, `packages/domain`, `packages/validation`, `packages/api-client`, shared config. Leave a documented place for `apps/mobile`.
- Next.js App Router, strict TypeScript, Tailwind, shadcn/ui and Radix, wired to the design tokens. No default shadcn look left untouched.
- Design tokens: colour, type, spacing, radii, borders, elevation, motion, breakpoints. Light and dark themes designed separately.
- Typography system with tabular numerals for financial figures.
- Core UI components: buttons, inputs, selects, date picker, dialogs, toasts, tables, tabs, cards, empty states, skeletons, status badges, a money display component and a money input component.
- The application shell: sidebar, top bar, corporation switcher placeholder, mobile navigation. Navigation shows only what exists. Unbuilt areas are hidden, not faked.
- Public marketing homepage plus Features, Pricing, About, Contact, Privacy and Terms page shells. No invented testimonials, numbers or logos. Legal pages are clearly marked as drafts pending legal review.
- Login and registration screens (interface only; real auth is Phase 2).
- `packages/domain` starter modules with unit tests: money (decimal arithmetic, rounding policies, formatting), dates (fiscal year boundaries, period helpers, timezone handling).
- Tooling: lint, format, type check, Vitest, Playwright skeleton, pgTAP skeleton.
- CI on every push: type check, lint, unit tests, build.
- Error monitoring boundary and `.env.example`.
- `README.md` with the exact commands to install, run, test and build.

## Not in this phase

Authentication, database tables, any financial feature.

## Advisor checkpoints

- Consult Fable if you need to depart from the approved repository layout or design system.
- Consult Fable before declaring the phase complete.

## Exit criteria

- CI is green.
- Money and date modules have passing unit tests, including rounding edge cases and fiscal-year boundaries.
- Every shell page is reviewed by screenshot at desktop, tablet and mobile widths in light and dark mode, with inconsistencies fixed.
- Keyboard navigation and visible focus work across the shell. An automated accessibility check passes on each page.
- Nothing on screen pretends to work.

## Finish

Update `STATUS.md` and `DECISIONS.md`. Give the hand-off report, including how to run the app and what to look at. Stop.
