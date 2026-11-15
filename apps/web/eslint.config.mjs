import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**']),
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='parseFloat']",
          message: 'parseFloat produces binary floats. Use Money / Dec from @northledger/domain.',
        },
        {
          selector: "Literal[value='SUPABASE_SECRET_KEY']",
          message: 'Only src/server/supabase/env.ts may name the secret key variable.',
        },
      ],
      // The secret-key client may only be imported by the few modules that need it (CLAUDE.md §7, TENANT-ISOLATION §2).
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/supabase/privileged', '@/server/supabase/privileged'],
              message:
                'The privileged (secret key) client is restricted to the allowlisted server modules in eslint.config.mjs.',
            },
          ],
        },
      ],
    },
  },
  {
    // Allowlist: signed-URL issuing and workflow calls (documents), sign-in audit events, the rate limiter.
    files: [
      'src/server/services/documents.ts',
      'src/server/services/audit-events.ts',
      'src/server/services/workflows.ts',
      'src/server/api/rate-limit.ts',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/server/supabase/env.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
]);
