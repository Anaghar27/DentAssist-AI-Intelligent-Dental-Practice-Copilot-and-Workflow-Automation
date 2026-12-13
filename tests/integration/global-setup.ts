import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import type { TestProject } from 'vitest/node'
import { getDemoPassword, getLocalSupabase } from '../../scripts/lib/local-supabase'
import { provisionLocalWriter } from '../../scripts/lib/local-clinical-writer'
import { startTestServer } from '../../scripts/lib/local-test-server'

declare module 'vitest' {
  export interface ProvidedContext {
    apiBaseUrl: string
    insuranceTransientUrl: string
    failureApiUrls: { timeout: string, malformed: string, failure: string }
  }
}

export default async function setup(project: TestProject) {
  const local = getLocalSupabase()
  getDemoPassword()
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed-demo-data.ts'], { stdio: 'inherit' })
  const writer = await provisionLocalWriter(`dentassist_m2_test_${randomBytes(5).toString('hex')}`, local.databaseUrl)
  const servers: Awaited<ReturnType<typeof startTestServer>>[] = []
  try {
    for (const scenario of [undefined, 'timeout', 'malformed', 'failure'] as const) {
      servers.push(await startTestServer(local, writer, { scenario, insuranceScenario: scenario }))
    }
    servers.push(await startTestServer(local, writer, { insuranceScenario: 'transient' }))
    project.provide('insuranceTransientUrl', servers[4]!.url)
    project.provide('apiBaseUrl', servers[0]!.url)
    project.provide('failureApiUrls', { timeout: servers[1]!.url, malformed: servers[2]!.url, failure: servers[3]!.url })
  }
  catch (error) {
    servers.forEach(server => server.stop())
    throw error
  }
  return () => {
    servers.forEach(server => server.stop())
  }
}
