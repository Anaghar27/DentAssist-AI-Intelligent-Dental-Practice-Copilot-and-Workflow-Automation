import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { getDemoPassword, getLocalSupabase } from './lib/local-supabase'
import { provisionLocalWriter } from './lib/local-clinical-writer'
import { startTestServer } from './lib/local-test-server'

const local = getLocalSupabase()
getDemoPassword()
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed-demo-data.ts'], { stdio: 'inherit' })
const writer = await provisionLocalWriter(`dentassist_m2_e2e_${randomBytes(5).toString('hex')}`, local.databaseUrl)
const demoEnabled = process.env.DENTASSIST_BROWSER_DEMO === '1'
const port = Number(process.env.DENTASSIST_BROWSER_BASE_PORT ?? 41927)
const server = await startTestServer(local, writer, { port: demoEnabled ? port + 1 : port, demoEnabled })
process.once('SIGTERM', server.stop)
process.once('SIGINT', server.stop)
server.process.once('exit', (code) => {
  process.exitCode = code ?? 0
})
