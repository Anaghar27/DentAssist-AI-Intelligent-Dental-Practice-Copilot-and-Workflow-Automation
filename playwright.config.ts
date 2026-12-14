import { defineConfig } from '@playwright/test'

const port = Number(process.env.DENTASSIST_BROWSER_BASE_PORT ?? 41927)
const url = `http://127.0.0.1:${port}`
const middlewareServer = {
  command: 'node --import tsx scripts/serve-browser-tests.ts',
  url: `${url}/api/health`,
  reuseExistingServer: false,
}
const servers = [middlewareServer]
if (process.env.DENTASSIST_TEST_DEMO === '1') {
  servers.push({ ...middlewareServer, command: `DENTASSIST_BROWSER_DEMO=1 ${middlewareServer.command}`, url: `http://127.0.0.1:${port + 1}/api/health` })
}
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  reporter: 'list',
  use: { baseURL: url, launchOptions: executablePath ? { executablePath } : {} },
  webServer: servers,
})
