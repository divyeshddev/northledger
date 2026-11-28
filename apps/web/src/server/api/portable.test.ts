import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
// @vitest-environment node
import { describe, expect, it } from 'vitest';

/**
 * Phase 8 portability check: the shared packages must run in a plain Node (or React Native / Hermes) runtime. Their sources may
 * import only relative files, each other, zod and decimal.js: never React, Next, Supabase, server-only or Node built-ins, and
 * never touch browser globals. (A real Expo scratch app is Phase 9; this is the static guard that keeps the door open.)
 */
const packages = [
  '../../packages/domain/src',
  '../../packages/validation/src',
  '../../packages/api-client/src',
].map((p) => resolve(process.cwd(), p));
const ALLOWED = [
  /^\./,
  /^@northledger\/(domain|validation|api-client)(\/|$)/,
  /^zod$/,
  /^decimal\.js$/,
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe('shared packages are portable', () => {
  const files = packages.flatMap(sources);
  it('finds the sources', () => expect(files.length).toBeGreaterThan(20));

  it('import only relative files, the shared packages, zod and decimal.js', () => {
    const bad: string[] = [];
    for (const f of files) {
      for (const m of readFileSync(f, 'utf8').matchAll(
        /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g,
      )) {
        if (!ALLOWED.some((re) => re.test(m[1]!))) bad.push(`${f.split('packages/')[1]}: ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('use no browser or Node-only globals', () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
        .replace(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g, "''");
      if (/\b(window|document)\.|\b(localStorage|sessionStorage|Buffer)\b|process\.env/.test(src))
        bad.push(f.split('packages/')[1]!);
    }
    expect(bad).toEqual([]);
  });
});
