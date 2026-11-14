// Generated database types (apps/web/src/server/supabase/database.types.ts) must match the live local schema.
// `--write` regenerates the file; without it the script fails on any difference (CI "database" job).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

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
  console.error(
    'database.types.ts is out of date with the schema. Run "pnpm db:types" and commit the result.',
  );
  process.exit(1);
} else {
  console.log('database.types.ts matches the schema.');
}
