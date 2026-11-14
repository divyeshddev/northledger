// Prints the local Supabase stack as KEY=VALUE lines for $GITHUB_ENV (CI). These are the throw-away demo keys of the local
// Docker stack, not secrets.
import { execFileSync } from 'node:child_process';
const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
});
const j = JSON.parse(out.slice(out.indexOf('{')));
console.log(`NEXT_PUBLIC_SUPABASE_URL=${j.API_URL}`);
console.log(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${j.PUBLISHABLE_KEY}`);
console.log(`SUPABASE_SECRET_KEY=${j.SECRET_KEY}`);
console.log(`NL_SUPABASE_URL=${j.API_URL}`);
console.log(`NL_SUPABASE_PUBLISHABLE_KEY=${j.PUBLISHABLE_KEY}`);
console.log(`NL_SUPABASE_SECRET_KEY=${j.SECRET_KEY}`);
console.log(`NL_DB_URL=${j.DB_URL}`);
