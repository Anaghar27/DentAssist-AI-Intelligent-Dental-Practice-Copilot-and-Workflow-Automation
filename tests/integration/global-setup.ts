// Integration test setup (real local services, no mocks).
//  1. Verifies the LOCAL Supabase stack is running (refuses non-loopback URLs).
//  2. Re-runs the idempotent seed so fixtures/positive controls exist.
//  3. Starts the production build (.output) on a free port for API tests, with ONLY public
//     Supabase configuration in its environment.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, openSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import type { TestProject } from 'vitest/node'
import { getDemoPassword, getLocalSupabase } from '../../scripts/lib/local-supabase'

declare module 'vitest' {
  export interface ProvidedContext {
    apiBaseUrl: string | null
  }
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port'))))
    })
  })
}

async function waitForHealth(url: string, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/api/health`)
      if (response.ok) return
    }
    catch {
      // not ready yet
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('Production server did not become healthy in time')
}

export default async function setup(project: TestProject) {
  const local = getLocalSupabase()
  getDemoPassword()
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed-demo-data.ts'], { stdio: 'inherit' })

  let server: ChildProcess | null = null
  const entry = '.output/server/index.mjs'
  if (existsSync(entry)) {
    const port = await freePort()
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      NUXT_PUBLIC_SUPABASE_URL: local.apiUrl,
      NUXT_PUBLIC_SUPABASE_KEY: local.publishableKey,
    }
    // Detached from the parent's pipes (so a stray server can never hold them open); server
    // stderr goes to a temp log for debugging.
    const logPath = join(tmpdir(), 'dentassist-integration-server.log')
    const logFd = openSync(logPath, 'w')
    server = spawn(process.execPath, [entry], { env, stdio: ['ignore', 'ignore', logFd] })
    const baseUrl = `http://127.0.0.1:${port}`
    try {
      await waitForHealth(baseUrl, 30_000)
    }
    catch (error) {
      server.kill('SIGTERM')
      throw new Error(`${(error as Error).message}. Server log: ${logPath}`, { cause: error })
    }
    project.provide('apiBaseUrl', baseUrl)
  }
  else {
    console.warn('[integration] .output not found: API tests will fail. Run `npm run build` first.')
    project.provide('apiBaseUrl', null)
  }

  return () => {
    server?.kill('SIGTERM')
  }
}
