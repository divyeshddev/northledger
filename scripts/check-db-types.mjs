// Generated database types (apps/web/src/server/supabase/database.types.ts) must match the live local schema.
// `--write` regenerates the file; without it the script fails on any difference (CI "database" job).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const target = new URL('../apps/web/src/server/supabase/database.types.ts', import.meta.url);
const generated = execFileSync(
  'pnpm',
  ['exec', 'supabase', 'gen', 'types', 'typescript', '--schema', 'public,workflow'],
  {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  },
);
const formatted = execFileSync(
  'pnpm',
  ['exec', 'prettier', '--stdin-filepath', 'database.types.ts'],
  {
    cwd: new URL('..', import.meta.url),
    input: generated,
    encoding: 'utf8',
  },
);
if (process.argv.includes('--write')) {
  writeFileSync(target, formatted);
  console.log('Wrote database.types.ts');
} else if (readFileSync(target, 'utf8') !== formatted) {
  // Show what differs so the file can be corrected from the CI log when no local stack is available.
  const generatedPath = join(tmpdir(), 'database.types.generated.ts');
  writeFileSync(generatedPath, formatted);
  try {
    execFileSync('diff', ['-u', target.pathname, generatedPath], { encoding: 'utf8' });
  } catch (e) {
    console.error(
      String(e.stdout ?? '')
        .split('\n')
        .slice(0, 400)
        .join('\n'),
    );
  }
  console.error(
    'database.types.ts is out of date with the schema. Run "pnpm db:types" and commit the result.',
  );
  process.exit(1);
} else {
  console.log('database.types.ts matches the schema.');
}
