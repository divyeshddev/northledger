import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Next replaces this marker package at build time; under Vitest it is an empty module.
      'server-only': fileURLToPath(new URL('./src/test/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // Integration tests need the local Supabase stack: `pnpm test:integration` (vitest.integration.config.ts).
    exclude: ['**/*.integration.test.ts', '**/node_modules/**'],
    globals: false,
  },
});
