/**
 * Semantic colour tokens. Light and dark are designed separately (DESIGN-SYSTEM §2, §5);
 * dark is not an inversion. Every text/background and focus pair is checked against
 * WCAG 2.2 AA in contrast.test.ts, and the values here were adjusted until they passed.
 */
export const colorKeys = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'muted',
  'muted-foreground',
  'border',
  'border-strong',
  'input',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'ring',
  'positive',
  'positive-soft',
  'positive-soft-foreground',
  'warning',
  'warning-soft',
  'warning-soft-foreground',
  'negative',
  'negative-soft',
  'negative-soft-foreground',
  'info-soft',
  'info-soft-foreground',
  'sidebar',
  'sidebar-foreground',
  'sidebar-muted-foreground',
  'sidebar-border',
  'sidebar-active',
  'sidebar-active-foreground',
  'overlay',
] as const;
export type ColorKey = (typeof colorKeys)[number];
export type ThemeColors = Record<ColorKey, string>;

export const lightColors: ThemeColors = {
  background: '#F7F3EA', // ivory
  foreground: '#0B1B2E', // midnight navy
  card: '#FFFFFF',
  'card-foreground': '#0B1B2E',
  muted: '#EFEADD',
  'muted-foreground': '#556577', // slate
  border: '#E4DFD3', // hairline rule
  'border-strong': '#B9B2A2',
  input: '#7C8591', // form-control border, >= 3:1 on card and ivory
  primary: '#0B1B2E', // action colour is ink, not green (Fable R2 L2)
  'primary-foreground': '#F7F3EA',
  secondary: '#E9E3D5',
  'secondary-foreground': '#0B1B2E',
  ring: '#2B6CB0',
  positive: '#1B6F54',
  'positive-soft': '#E3F1EB',
  'positive-soft-foreground': '#14543F',
  warning: '#8A5E0E',
  'warning-soft': '#F6ECD4',
  'warning-soft-foreground': '#6B470A',
  negative: '#A23B3B',
  'negative-soft': '#F6E3E1',
  'negative-soft-foreground': '#7F2B2B',
  'info-soft': '#E4EAF2',
  'info-soft-foreground': '#1F3A5C',
  sidebar: '#0B1B2E',
  'sidebar-foreground': '#F1ECE0',
  'sidebar-muted-foreground': '#9FB0C2',
  'sidebar-border': '#22344B',
  'sidebar-active': '#16293F',
  'sidebar-active-foreground': '#FFFFFF',
  overlay: '#0B1B2E',
};

export const darkColors: ThemeColors = {
  background: '#0A121C',
  foreground: '#E9E5DA',
  card: '#111C2A',
  'card-foreground': '#E9E5DA',
  muted: '#16243A',
  'muted-foreground': '#9AA8B6',
  border: '#223246',
  'border-strong': '#34485F',
  input: '#6F8096',
  primary: '#E9E5DA', // ivory fill with ink text
  'primary-foreground': '#0A121C',
  secondary: '#1A2A3F',
  'secondary-foreground': '#E9E5DA',
  ring: '#7FB2F0',
  positive: '#46B58E',
  'positive-soft': '#12302A',
  'positive-soft-foreground': '#7AD3B1',
  warning: '#D9A441',
  'warning-soft': '#33280F',
  'warning-soft-foreground': '#E8BE68',
  negative: '#E07C7C',
  'negative-soft': '#3A1E22',
  'negative-soft-foreground': '#F0A3A3',
  'info-soft': '#16283F',
  'info-soft-foreground': '#9CC3F0',
  sidebar: '#070D15',
  'sidebar-foreground': '#E9E5DA',
  'sidebar-muted-foreground': '#8FA1B4',
  'sidebar-border': '#1A2838',
  'sidebar-active': '#12202F',
  'sidebar-active-foreground': '#FFFFFF',
  overlay: '#000000',
};
