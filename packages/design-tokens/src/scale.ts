/** Non-colour tokens. Spacing is a 4-pt grid. */
export const spacing = {
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  6: '24px',
  8: '32px',
  12: '48px',
  16: '64px',
} as const;

/** Never above 12px except pills (DESIGN-SYSTEM §2). */
export const radii = { sm: '2px', md: '4px', lg: '8px', pill: '9999px' } as const;

export const borders = { hairline: '1px' } as const;

/** Two levels only: resting uses a hairline (no shadow); overlay for menus and dialogs. */
export const elevation = {
  resting: 'none',
  overlay: '0 8px 24px -6px rgb(11 27 46 / 0.18), 0 2px 6px -2px rgb(11 27 46 / 0.12)',
  'overlay-dark': '0 8px 24px -6px rgb(0 0 0 / 0.6), 0 2px 6px -2px rgb(0 0 0 / 0.5)',
} as const;

export const motion = {
  fast: '120ms',
  base: '200ms',
  easing: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

export const breakpoints = { xs: 480, sm: 768, md: 1024, lg: 1280, xl: 1536 } as const;

/** rem scale from DESIGN-SYSTEM §2. */
export const fontSizes = {
  meta: '0.75rem',
  label: '0.875rem',
  body: '1rem',
  lead: '1.125rem',
  section: '1.5rem',
  page: '2rem',
  hero: '2.75rem',
} as const;

export const fonts = {
  serif: "'Newsreader Variable', 'Iowan Old Style', Georgia, serif",
  sans: "'Inter Variable', system-ui, -apple-system, 'Segoe UI', sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
} as const;
