// Fails when a secret could reach a browser bundle (TENANT-ISOLATION §4 #20; spec 6.3, 22.2).
// Scans everything Next.js ships to browsers (.next/static) after `next build`:
//   * any Supabase secret key ("sb_secret_..."),
//   * the literal value of SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY if they are set in this environment,
//   * any JWT whose payload carries role "service_role",
//   * the NAME of the secret-key variable (it must never appear in client code).
// Usage: node scripts/check-client-bundle.mjs [path-to-.next/static]
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'apps/web/.next/static';
if (!existsSync(root)) {
  console.error(`No build output at ${root}. Run "pnpm build" first.`);
  process.exit(2);
}

const literals = [process.env.SUPABASE_SECRET_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY].filter(
  (v) => v && v.length > 16,
);
const forbidden = [
  { name: 'Supabase secret key prefix', re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: 'secret-key variable name', re: /SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY/ },
];
const jwtRe = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(js|mjs|css|html|json|map|txt)$/.test(name)) yield p;
  }
}

const problems = [];
let files = 0;
for (const file of walk(root)) {
  files += 1;
  const text = readFileSync(file, 'utf8');
  for (const lit of literals)
    if (text.includes(lit)) problems.push(`${file}: contains the literal value of a server secret`);
  for (const { name, re } of forbidden) if (re.test(text)) problems.push(`${file}: ${name}`);
  for (const m of text.matchAll(jwtRe)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      if (payload.role === 'service_role') problems.push(`${file}: a JWT with role "service_role"`);
    } catch {
      /* not a JWT payload */
    }
  }
}
if (files === 0) {
  console.error('Scanned 0 files: refusing to report success.');
  process.exit(2);
}
if (problems.length) {
  console.error(`Client bundle check FAILED (${files} files scanned):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`Client bundle check passed: ${files} files scanned, no secret key material found.`);
