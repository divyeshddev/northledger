import { defineConfig } from 'vitest/config';

// These tests need the local Supabase stack (`pnpm exec supabase start`); they are not part of `pnpm test`.
// Run them with `pnpm test:integration`. One worker, files in sequence: they share one database.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    globalSetup: ['./src/global-setup.ts'],
  },
});
