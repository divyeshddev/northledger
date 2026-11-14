import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// API tests against the real local Supabase stack with real sign-ins. Not part of `pnpm test`; run `pnpm test:integration`.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./src/test/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.integration.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    setupFiles: ['./src/test/load-stack-env.ts'],
  },
});
