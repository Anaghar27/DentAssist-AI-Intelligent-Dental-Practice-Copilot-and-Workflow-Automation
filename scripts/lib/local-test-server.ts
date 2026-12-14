import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdtempSync, openSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { LocalSupabase } from './local-supabase'

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => typeof address === 'object' && address ? resolve(address.port) : reject(new Error('No test server port')))
    })
  })
}

export async function startTestServer(
  local: LocalSupabase, writerUrl: string,
  options: { port?: number, scenario?: 'timeout' | 'malformed' | 'failure', insuranceScenario?: 'timeout' | 'malformed' | 'failure' | 'transient', disableLiveInference?: boolean, demoEnabled?: boolean, demoProviderFixture?: boolean } = {},
) {
  const entry = '.output/server/index.mjs'
  if (!existsSync(entry)) throw new Error('Run npm run build before starting production tests.')
  const port = options.port ?? await freePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const logPath = join(mkdtempSync(join(tmpdir(), 'dentassist-test-')), 'server.log')
  const log = openSync(logPath, 'w', 0o600)
  const arguments_ = options.demoProviderFixture
    ? ['--import', './tests/integration/helpers/public-openai-fetch.mjs', entry]
    : [entry]
  const processHandle = spawn(process.execPath, arguments_, {
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
      NUXT_PUBLIC_SUPABASE_URL: local.apiUrl, NUXT_PUBLIC_SUPABASE_KEY: local.publishableKey,
      NUXT_DEMO_LIVE_INFERENCE: options.demoProviderFixture ? 'true' : 'false',
      NUXT_DEMO_OPENAI_API_KEY: options.demoProviderFixture ? 'private-test-key-sentinel' : '',
      NUXT_PUBLIC_DEMO_ENABLED: options.demoEnabled ? 'true' : 'false',
      NUXT_PUBLIC_TURNSTILE_SITE_KEY: options.demoEnabled ? 'local-demo-integration-fixture' : '',
      NUXT_CLINICAL_WRITER_URL: writerUrl, NUXT_AI_PROVIDER_MODE: options.disableLiveInference ? 'openai' : 'mock',
      NUXT_INFERENCE_DISABLED: options.disableLiveInference ? 'true' : 'false', NUXT_STORAGE_PROVIDER_MODE: 'mock',
      NUXT_INSURANCE_PROVIDER_MODE: options.disableLiveInference ? 'openai' : 'mock', NUXT_INSURANCE_MOCK_SCENARIO: options.insuranceScenario ?? '',
      NUXT_KNOWLEDGE_PROVIDER_MODE: options.disableLiveInference ? 'openai' : 'mock',
      NUXT_KNOWLEDGE_MOCK_SCENARIO: options.scenario ?? '',
      NUXT_KNOWLEDGE_DEADLINE_MS: options.scenario === 'timeout' ? '25' : '15000',
      NUXT_INSURANCE_DEADLINE_MS: options.insuranceScenario === 'timeout' ? '45' : '30000',
      NUXT_CLINICAL_MOCK_SCENARIO: options.scenario ?? '',
      NUXT_CLINICAL_DEADLINE_MS: options.scenario === 'timeout' ? '45' : '30000',
    },
    stdio: ['ignore', 'ignore', log],
  })
  closeSync(log)
  const deadline = Date.now() + 30_000
  try {
    while (Date.now() < deadline && processHandle.exitCode === null) {
      try {
        if ((await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })).ok) {
          return { url: baseUrl, logPath, stop: () => processHandle.kill('SIGTERM'), process: processHandle }
        }
      }
      catch {
        // Wait for the production listener.
      }
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    throw new Error(`Production test server did not start. See ${logPath}.`)
  }
  catch (error) {
    processHandle.kill('SIGTERM')
    throw error
  }
}
