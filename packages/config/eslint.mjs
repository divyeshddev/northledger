import tseslint from 'typescript-eslint';

/** Packages that must stay framework-free (CLAUDE.md §7, ARCHITECTURE §A.2). */
const FRAMEWORK_PATTERNS = [
  'react',
  'react/*',
  'react-dom',
  'react-dom/*',
  'react-native',
  'react-native/*',
  'next',
  'next/*',
  '@supabase/*',
  'radix-ui',
  '@radix-ui/*',
  'lucide-react',
  'sonner',
];

const base = [
  { ignores: ['**/dist/**', '**/.next/**', '**/node_modules/**', '**/coverage/**'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='parseFloat']",
          message: 'parseFloat produces binary floats. Use Money / Dec from @northledger/domain.',
        },
      ],
    },
  },
];

/** For pure-logic packages: no framework imports and no imports from apps/. */
export const pureTypeScript = [
  ...base,
  {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: FRAMEWORK_PATTERNS,
              message: 'This package must not import React, Next.js, Supabase or UI libraries.',
            },
            {
              group: ['**/apps/**', '@northledger/web'],
              message: 'Packages may not import from apps/.',
            },
          ],
        },
      ],
    },
  },
];

export const typescript = base;
