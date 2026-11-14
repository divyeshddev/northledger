import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTokensCss, contrastRatio, darkColors, lightColors, type ThemeColors } from './index';

/** [foreground token, background token, minimum ratio, why] */
type Pair = [keyof ThemeColors, keyof ThemeColors, number, string];

const TEXT = 4.5; // WCAG 1.4.3 normal text
const UI = 3; // WCAG 1.4.11 non-text contrast and focus indicators

const pairs: Pair[] = [
  ['foreground', 'background', TEXT, 'body text on page'],
  ['card-foreground', 'card', TEXT, 'text on cards and tables'],
  ['foreground', 'muted', TEXT, 'text on muted surfaces'],
  ['muted-foreground', 'background', TEXT, 'secondary text on page'],
  ['muted-foreground', 'card', TEXT, 'secondary text on cards'],
  ['muted-foreground', 'muted', TEXT, 'secondary text on muted surfaces'],
  ['primary-foreground', 'primary', TEXT, 'primary button label'],
  ['secondary-foreground', 'secondary', TEXT, 'secondary button label'],
  ['positive', 'background', TEXT, 'positive figures on page'],
  ['positive', 'card', TEXT, 'positive figures on cards'],
  ['negative', 'background', TEXT, 'negative figures on page'],
  ['negative', 'card', TEXT, 'negative figures on cards'],
  ['warning', 'background', TEXT, 'attention text on page'],
  ['warning', 'card', TEXT, 'attention text on cards'],
  ['positive-soft-foreground', 'positive-soft', TEXT, 'positive badge'],
  ['warning-soft-foreground', 'warning-soft', TEXT, 'warning badge'],
  ['negative-soft-foreground', 'negative-soft', TEXT, 'negative badge'],
  ['info-soft-foreground', 'info-soft', TEXT, 'info badge'],
  ['sidebar-foreground', 'sidebar', TEXT, 'sidebar text'],
  ['sidebar-muted-foreground', 'sidebar', TEXT, 'sidebar secondary text'],
  ['sidebar-active-foreground', 'sidebar-active', TEXT, 'active sidebar item'],
  ['sidebar-muted-foreground', 'sidebar-active', TEXT, 'sidebar secondary text on active item'],
  ['ring', 'background', UI, 'focus ring on page'],
  ['ring', 'card', UI, 'focus ring on cards'],
  ['ring', 'sidebar', UI, 'focus ring on sidebar'],
  ['input', 'card', UI, 'form control border on card'],
  ['input', 'background', UI, 'form control border on page'],
];

for (const [name, colors] of [
  ['light', lightColors],
  ['dark', darkColors],
] as const) {
  describe(`${name} theme contrast (WCAG 2.2 AA)`, () => {
    it.each(pairs)('%s on %s >= %f (%s)', (fg, bg, min) => {
      const ratio = contrastRatio(colors[fg], colors[bg]);
      expect(
        ratio,
        `${fg} ${colors[fg]} on ${bg} ${colors[bg]} = ${ratio.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(min);
    });
  });
}

describe('generated tokens.css', () => {
  it('is in sync with the TypeScript tokens', () => {
    const onDisk = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
    expect(onDisk).toBe(buildTokensCss());
  });
});
