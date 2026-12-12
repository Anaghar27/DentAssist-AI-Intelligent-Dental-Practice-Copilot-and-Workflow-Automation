import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Unit tests: pure TypeScript, no network, no database.
export default defineConfig({
  resolve: {
    alias: {
      '#shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
})
