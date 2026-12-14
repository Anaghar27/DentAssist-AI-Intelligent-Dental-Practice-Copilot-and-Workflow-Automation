import { pathToFileURL } from 'node:url'

export async function measureProtected(env, request = fetch, now = () => performance.now()) {
  const url = URL.canParse(env.DENTASSIST_STAGING_DEMO_ORIGIN) ? new URL(env.DENTASSIST_STAGING_DEMO_ORIGIN) : null
  if (!url || url.protocol !== 'https:' || !url.hostname.endsWith('.vercel.app')
    || url.origin !== env.DENTASSIST_STAGING_DEMO_ORIGIN || !env.DENTASSIST_APPROVED_STAGING_MEASUREMENT
    || !env.DENTASSIST_STAGING_DEMO_COOKIE) throw new Error('A protected demo origin, approved window and visitor session are required.')
  const headers = { cookie: env.DENTASSIST_STAGING_DEMO_COOKIE }
  if (env.DENTASSIST_STAGING_VERCEL_PROTECTION_BYPASS) headers['x-vercel-protection-bypass'] = env.DENTASSIST_STAGING_VERCEL_PROTECTION_BYPASS
  const sample = async () => {
    const start = now()
    const response = await request(url.origin + '/api/dashboard/stats', { redirect: 'error', headers, signal: AbortSignal.timeout(10000) })
    const result = await response.json()
    if (response.status !== 200 || !result.success) throw new Error(`Protected measurement aborted with HTTP ${response.status}.`)
    return Math.round(now() - start)
  }
  const summarize = (times) => {
    const sorted = [...times].sort((a, b) => a - b)
    const percentile = p => sorted[Math.ceil(sorted.length * p) - 1]
    return { count: sorted.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: sorted.at(-1) }
  }
  const firstRequestMs = await sample()
  const sequential = []
  for (let i = 0; i < 30; i++) sequential.push(await sample())
  const parallel = await Promise.all(Array.from({ length: 5 }, sample))
  const warm = summarize(sequential)
  const wave = summarize(parallel)
  return { firstRequestMs, warm, wave, passesWarm: warm.p95Ms <= 2000 && wave.p95Ms <= 2000 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await measureProtected(process.env)
    console.log(JSON.stringify(result))
    if (!result.passesWarm) process.exitCode = 1
  }
  catch {
    console.error('Protected measurement stopped. Check the approved origin, bounded window, credentials, and sanitized server logs.')
    process.exitCode = 1
  }
}
