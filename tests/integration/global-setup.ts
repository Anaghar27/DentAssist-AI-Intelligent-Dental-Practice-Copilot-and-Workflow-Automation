import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { Pool } from 'pg'
import type { TestProject } from 'vitest/node'
import { assertLoopbackUrl, getDemoPassword, getLocalSupabase } from '../../scripts/lib/local-supabase'
import { provisionLocalWriter } from '../../scripts/lib/local-clinical-writer'
import { startTestServer } from '../../scripts/lib/local-test-server'

declare module 'vitest' {
  export interface ProvidedContext {
    apiBaseUrl: string
    insuranceTransientUrl: string
    inferenceDisabledUrl: string
    demoApiUrl: string
    demoFailureUrl: string
    demoMisconfiguredUrl: string
    demoLiveUrl: string
    failureApiUrls: { timeout: string, malformed: string, failure: string }
    failureApiLog: string
  }
}

export default async function setup(project: TestProject) {
  const local = getLocalSupabase()
  getDemoPassword()
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed-demo-data.ts'], { stdio: 'inherit' })
  const writer = await provisionLocalWriter(`dentassist_m2_test_${randomBytes(5).toString('hex')}`, local.databaseUrl)
  const demo = process.env.DENTASSIST_TEST_DEMO === '1'
  let operator: Pool | undefined
  async function cleanup() {
    servers.forEach(server => server.stop())
    if (operator) {
      try {
        await operator.query('update private.demo_control set enabled = false where singleton')
      }
      finally {
        await operator.end()
      }
    }
  }
  const servers: Awaited<ReturnType<typeof startTestServer>>[] = []
  try {
    for (const scenario of [undefined, 'timeout', 'malformed', 'failure'] as const) {
      servers.push(await startTestServer(local, writer, { scenario, insuranceScenario: scenario }))
    }
    servers.push(await startTestServer(local, writer, { insuranceScenario: 'transient' }))
    servers.push(await startTestServer(local, writer, { disableLiveInference: true }))
    project.provide('inferenceDisabledUrl', servers[5]!.url)
    project.provide('insuranceTransientUrl', servers[4]!.url)
    if (demo) {
      if (!local.databaseUrl) throw new Error('Local database is required for public demo tests.')
      assertLoopbackUrl(local.databaseUrl)
      operator = new Pool({ connectionString: local.databaseUrl })
      await operator.query('update private.demo_control set enabled = true where singleton')
      servers.push(await startTestServer(local, writer, { demoEnabled: true }))
      project.provide('demoApiUrl', servers[6]!.url)
      servers.push(await startTestServer(local, writer, { demoEnabled: true, scenario: 'failure' }))
      project.provide('demoFailureUrl', servers[7]!.url)
      servers.push(await startTestServer(local, writer, { demoEnabled: true, disableLiveInference: true }))
      project.provide('demoMisconfiguredUrl', servers[8]!.url)
      const live = await startTestServer(local, writer, { demoEnabled: true, demoProviderFixture: true })
      servers.push(live)
      project.provide('demoLiveUrl', live.url)
    }
    project.provide('apiBaseUrl', servers[0]!.url)
    project.provide('failureApiUrls', { timeout: servers[1]!.url, malformed: servers[2]!.url, failure: servers[3]!.url })
    project.provide('failureApiLog', servers[3]!.logPath)
  }
  catch (error) {
    await cleanup()
    throw error
  }
  return cleanup
}
