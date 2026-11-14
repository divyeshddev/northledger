# NorthLedger — Design System

**Status: DRAFT v0.2 (Phase 0, reconciled with Fable reviews 1–2; awaiting owner approval).** Direction only; Phase 1 builds and visually verifies it (desktop/tablet/mobile, light/dark). Hex values are proposals that **must pass the automated contrast checks in Phase 1**; none has been measured yet (my rough hand estimate for emerald-on-ivory is ≈ 4.7:1, not a verified figure). Font availability and licences are checked in Phase 1 before adoption.

## 1. Brand direction — "Quiet luxury meets modern financial technology"

Calm, exact, unhurried. A private-bank statement rather than a startup dashboard: generous whitespace, thin rules instead of boxes, numerals as the hero, colour used to *mean* something (money in, money out, attention). No neon, no gradient fills, no glass, no oversized radii, no decorative illustration. Brand name, palette, fonts and logo live in `packages/design-tokens` and one `brand.config.ts` (spec 3.1: centralised; domain/trademark availability not assumed).

## 2. Tokens (single source: `packages/design-tokens`, emitted as CSS variables for web and a typed theme for React Native)

**Colour — light**

| Token | Value (proposal) | Use |
|---|---|---|
| `--ink` | `#0B1B2E` (midnight navy) | primary text, sidebar background |
| `--charcoal` | `#1F2630` | secondary surfaces, table headers on dark |
| `--ivory` | `#F7F3EA` | page background |
| `--paper` | `#FFFFFF` | cards/tables |
| `--slate` | `#5B6B7C` | secondary text, icons |
| `--rule` | `#E4DFD3` | hairline dividers |
| `--emerald` | `#1F7A5C` | positive/inflow and success only |
| `--action` | `#0B1B2E` ink-navy fill, ivory text | primary buttons and links (Fable R2 L2: action colour ≠ money-in colour, so a green button never reads as "income") |
| `--emerald-soft` | `#E3F1EB` | positive tint |
| `--amber` | `#9A6A12` | attention (review required, due soon) |
| `--ruby` | `#A23B3B` | negative/overdue/destructive |
| `--focus` | `#2B6CB0` | focus ring (≥ 3:1 against adjacent colours) |

**Colour — dark** (designed, not inverted): background `#0A121C`, raised `#111C2A`, border `#223246`, text `#E9E5DA`, secondary `#9AA8B6`, emerald `#46B58E`, amber `#D9A441`, ruby `#E07C7C`, focus `#7FB2F0`. Chart palette defined separately per theme, colour-blind-safe, with direct labels/patterns so colour is never the only channel (WCAG 2.2 1.4.1).

**Typography.** Display/headings: a refined serif (candidates: Newsreader or Fraunces — check licence/availability/subsetting). UI/body: a neutral humanist or grotesque sans (candidate: Inter or similar) with `font-variant-numeric: tabular-nums` and `lining-nums` for **every** financial figure (`.num`). Scale (rem): 0.75 meta · 0.875 labels/table · 1 body · 1.125 lead · 1.5 section · 2 page title · 2.75 hero metric. Metrics are serif or sans-tabular (decide by visual test); negative numbers use a true minus and parentheses option per user setting; currency formatting from one `<Money>` component (locale `en-CA`/`fr-CA` ready).

**Spacing** 4-pt grid (`4 8 12 16 24 32 48 64`). **Radii** `2 / 4 / 8` (cards 4–6; never > 12 except pills). **Borders** 1px hairlines. **Elevation** two levels only (resting hairline; overlay shadow for menus/dialogs). **Motion** 120–200 ms ease-out for state changes, 0 under `prefers-reduced-motion`. **Breakpoints** 480 / 768 / 1024 / 1280 / 1536.

## 3. Application shell and navigation

- **Desktop ≥ 1024:** fixed navy sidebar (collapsible to icons), top bar with **corporation switcher** (and workspace switcher for multi-workspace users — accountants), period selector, search, notifications, profile. Content max width ~1280 with generous margins.
- **Tablet 768–1023:** collapsed icon rail + sheet.
- **Mobile < 768:** bottom navigation (Home, Invoices, Add (+), Expenses, More); drawer for the rest; sticky "Add receipt" camera action; tables become stacked rows with the primary figure right-aligned.
- Navigation per spec 19.4, grouped Workspace / Business / Finances / Insights / Organization / Settings, extended by Time, Shareholder loan, Banking; **items for unbuilt phases are not shown** (CLAUDE.md §10.1).
- Role-aware: items the role cannot use are hidden *and* enforced server-side. Lapsed subscription and locked-period states have explicit, calm banners with the next action (export is always reachable).

## 4. Components

shadcn/ui + Radix primitives restyled from tokens (no unmodified template look). Domain components: `Money`, `MetricGroup` (hero figure + delta + sparkline, never a card grid), `LedgerTable` (TanStack Table; sticky header, right-aligned tabular numerals, row drill-down, density toggle, keyboard navigation, mobile row layout), `StatusPill` (derived invoice status; text + icon, never colour alone), `PeriodSelector`, `CorporationSwitcher`, `ReceiptCapture` (camera/upload, EXIF-safe, progress), `Timeline` (activity), `AccountantFlag` ("Accountant review required" chip with reason), `EstimateBadge` (jurisdiction · year · rule version · verification status), `DisclaimerFooter`, `EmptyState` (explains + one action), `Skeletons`, `ConfirmDialog` (destructive and period-lock actions state exact consequence), `Toast`.

Forms: React Hook Form + shared Zod; inline validation on blur; amounts typed as strings; autosave drafts for long forms; keyboard-first (Tab order, Enter submit, `⌘K` command palette in Phase 6+).

## 5. Dark mode

Own palette (above), tested for table/gridline legibility, chart contrast, focus rings, input borders, disabled states, and skeletons. Theme: system default with explicit toggle; no flash on load (class set before paint).

## 6. Accessibility (WCAG 2.2 AA target)

Semantic landmarks; labelled controls; visible 2 px focus ring; target size ≥ 24 px (≥ 44 px on touch); `aria-live` for toasts and async status; tables with proper headers and `scope`; charts have text alternatives and a data-table view; dialogs trap focus and restore it; reduced motion respected; error messages programmatically associated; no information by colour alone; zoom to 400% without loss. CI: axe via Playwright on every route; manual keyboard and screen-reader passes per phase exit (VoiceOver + NVDA).

## 7. Visual QA (Phase 1+)

For each phase: screenshots at 375 / 768 / 1280 in light and dark for every new page and state (loading, empty, error, populated, long text, large numbers, RTL not required). A page that renders is not a page that is finished (CLAUDE.md §9).
