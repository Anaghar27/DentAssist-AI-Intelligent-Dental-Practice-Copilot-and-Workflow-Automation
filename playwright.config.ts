import { defineConfig } from '@playwright/test'

const url = 'http://127.0.0.1:41927'
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  reporter: 'list',
  use: { baseURL: url, launchOptions: executablePath ? { executablePath } : {} },
  webServer: {
    command: 'node --import tsx scripts/serve-browser-tests.ts',
    url: `${url}/api/health`,
    reuseExistingServer: false,
  },
})
