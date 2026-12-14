// Local-only Supabase access for setup scripts and integration tests.
//
// The privileged (secret/service-role) key is read at runtime from `supabase status` for the
// LOCAL Docker stack only. It is never written to disk, never placed in the Nuxt environment and
// never logged. Any non-loopback API URL is refused so these scripts cannot touch hosted projects.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export interface LocalSupabase {
  apiUrl: string
  databaseUrl?: string
  publishableKey: string
  /** Privileged key: setup/fixtures only. Never pass to application code. */
  secretKey: string
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

export function assertLoopbackUrl(url: string): void {
  let host: string
  try {
    host = new URL(url).hostname
  }
  catch {
    throw new Error(`Refusing to use an invalid Supabase URL.`)
  }
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error(`Refusing to run against non-local Supabase host "${host}". These scripts are local-only.`)
  }
}

export function getLocalSupabase(): LocalSupabase {
  let raw: string
  try {
    const workdir = process.env.DENTASSIST_LOCAL_SUPABASE_WORKDIR
    raw = execFileSync('supabase', ['status', '-o', 'json', ...(workdir ? ['--workdir', workdir] : [])], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  }
  catch {
    throw new Error('Local Supabase is not running. Start Docker, then run `supabase start` (npm run db:start).')
  }
  const status = JSON.parse(raw) as Record<string, string | undefined>
  const apiUrl = status.API_URL
  const publishableKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY
  const secretKey = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY
  if (!apiUrl || !publishableKey || !secretKey) {
    throw new Error('`supabase status` did not report API_URL and keys. Is the local stack healthy?')
  }
  assertLoopbackUrl(apiUrl)
  return { apiUrl, databaseUrl: status.DB_URL, publishableKey, secretKey }
}

/** Load ./.env into process.env (without overriding existing variables). */
export function loadDotEnv(): void {
  const path = resolve(process.cwd(), '.env')
  if (existsSync(path)) process.loadEnvFile(path)
}

export function getDemoPassword(): string {
  loadDotEnv()
  const password = process.env.DEMO_STAFF_PASSWORD
  if (!password || password.startsWith('<') || password.length < 12) {
    throw new Error(
      'DEMO_STAFF_PASSWORD must be set (min 12 chars) in .env or the environment. Run `npm run env:local` to generate one.',
    )
  }
  return password
}
