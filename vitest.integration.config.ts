import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Integration tests: real local Supabase (Docker) + real non-service-role JWTs.
// Prerequisites: `supabase start`, `npm run db:seed`. API tests also need `npm run build`.
export default defineConfig({
  resolve: {
    alias: {
      '#shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/integration/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
})
