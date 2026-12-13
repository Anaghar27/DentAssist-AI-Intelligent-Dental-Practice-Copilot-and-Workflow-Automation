import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import pg from 'pg'
import type { Database } from '../shared/types/database'
import { MOCK_SPACE, mockEmbedding } from '../server/services/knowledge-core'
import { getLocalSupabase, assertLoopbackUrl } from './lib/local-supabase'
import { provisionLocalWriter } from './lib/local-clinical-writer'
import { startTestServer } from './lib/local-test-server'

const local = getLocalSupabase()
assertLoopbackUrl(local.databaseUrl!)
assert.equal(new URL(local.databaseUrl!).port, process.env.DENTASSIST_M6_DB_PORT)
assert.ok(/^dentassist-ai-m6-/.test(process.env.DENTASSIST_M6_PROJECT ?? ''))
const pool = new pg.Pool({ connectionString: local.databaseUrl })
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const operator = createClient<Database>(local.apiUrl, local.secretKey, options)
const server = await startTestServer(local, await provisionLocalWriter('dentassist_m2_m6_performance'))
const actors: { cookie: string, id: string }[] = []
const samples = new Map<string, number[]>()
const roleNames = ['assistant', 'dentist', 'admin_staff', 'practice_admin'] as const
const question = 'What is dry mouth and why is saliva important?'
const vector = JSON.stringify(mockEmbedding(question))

function add(label: string, duration: number) {
  const values = samples.get(label) ?? []
  values.push(duration)
  samples.set(label, values)
}

async function actor(index: number) {
  const email = `m6-traffic-${index}-${randomBytes(4).toString('hex')}@dentassist.test`
  const password = randomBytes(18).toString('hex')
  const created = await operator.auth.admin.createUser({ email, password, email_confirm: true })
  assert.equal(created.error, null)
  const id = created.data.user!.id
  const profile = await operator.from('profiles').insert({ id, full_name: 'Synthetic load actor', role: roleNames[index % roleNames.length]! })
  assert.equal(profile.error, null)
  const cookies = new Map<string, string>()
  const client = createServerClient<Database>(local.apiUrl, local.publishableKey, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: list => list.forEach(({ name, value }) => cookies.set(name, value)),
    },
  })
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null)
  return { id, cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '), client }
}

async function http(label: string, path: string, cookie: string, body?: object) {
  const now = performance.now()
  const r = await fetch(server.url + path, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await r.json()
  add(label, performance.now() - now)
  assert.equal(r.status, 200, `${label} ${r.status} ${payload.error?.code ?? ''}`)
  return payload.data
}

async function connections() {
  return (await pool.query('select count(*)::integer as count from pg_stat_activity where datname = current_database()')).rows[0]!.count
}

try {
  for (let i = 0; i < 16; i++) actors.push(await actor(i))
  const retrieval = await actor(16)
  const db = await pool.connect()
  try {
    await db.query('begin read only')
    await db.query('set local role authenticated')
    await db.query('select set_config(\'request.jwt.claims\', $1, true)', [JSON.stringify({ sub: retrieval.id, role: 'authenticated' })])
    const sql = 'select * from public.match_knowledge($1::extensions.vector,$2,false,5)'
    await db.query(sql, [vector, MOCK_SPACE])
    for (let i = 0; i < 30; i++) {
      const start = performance.now()
      const result = await db.query(sql, [vector, MOCK_SPACE])
      assert.equal(result.rows[0]?.source_key, 'dry-mouth')
      add('pgvector SQL', performance.now() - start)
    }
    const plan = await db.query('explain (analyze, buffers, format json) ' + sql, [vector, MOCK_SPACE])
    console.log(JSON.stringify({ explain: plan.rows[0] }))
  }
  finally {
    await db.query('rollback')
    db.release()
  }

  const query = { query_vector: vector, space: MOCK_SPACE, public_only: false, result_limit: 5 }
  assert.equal((await retrieval.client.rpc('match_knowledge', query)).error, null)
  for (let i = 0; i < 30; i++) {
    const start = performance.now()
    assert.equal((await retrieval.client.rpc('match_knowledge', query)).error, null)
    add('PostgREST retrieval', performance.now() - start)
  }
  await http('warm-up', '/api/knowledge/query', retrieval.cookie, { question })
  await http('warm-up', '/api/dashboard/stats', retrieval.cookie)
  await http('warm-up', '/api/education/drafts', retrieval.cookie, { topic: 'dry-mouth', idempotencyKey: crypto.randomUUID() })
  const beforeConnections = await connections()
  let index = 0
  for (let i = 0; i < 30; i++) {
    const { cookie } = actors[index++ % actors.length]!
    const answer = await http('Knowledge sequential', '/api/knowledge/query', cookie, { question })
    assert.equal(answer.status, 'answered')
    await http('Dashboard sequential', '/api/dashboard/stats', cookie)
    await http('Education sequential', '/api/education/drafts', cookie, { topic: 'dry-mouth', idempotencyKey: crypto.randomUUID() })
  }

  const waves = []
  let peakConnections = beforeConnections
  for (const concurrency of [1, 5, 10, 20]) {
    for (let wave = 0; wave < 2; wave++) {
      const start = performance.now()
      const active = Promise.all(Array.from({ length: concurrency }, () => http(
        `Knowledge concurrent ${concurrency}`, '/api/knowledge/query', actors[index++ % actors.length]!.cookie, { question },
      )))
      const [answers, activeConnections] = await Promise.all([active, connections()])
      assert.ok(answers.every(answer => answer.status === 'answered'))
      peakConnections = Math.max(peakConnections, activeConnections)
      const durationMs = performance.now() - start
      waves.push({ concurrency, durationMs, throughputPerSecond: Math.round(concurrency * 1000 / durationMs) })
    }
  }
  for (const [name, values] of samples) {
    const sorted = values.toSorted((a, b) => a - b)
    const percentile = (p: number) => Number(sorted[Math.ceil(sorted.length * p) - 1]!.toFixed(3))
    const p95 = percentile(0.95)
    console.log(JSON.stringify({ name, n: values.length, p50: percentile(0.50), p95, max: percentile(1) }))
    if (name !== 'warm-up') assert.ok(p95 < (/retrieval|pgvector/.test(name) ? 200 : /concurrent/.test(name) ? 1000 : 500))
  }
  const usage = await import('node:child_process').then(module => module.execFileSync(
    'ps', ['-p', String(server.process.pid), '-o', '%cpu=,rss='], { encoding: 'utf8' }).trim().split(/\s+/u).map(Number))
  console.log(JSON.stringify({ waves, beforeConnections, peakSampledConnections: peakConnections,
    afterConnections: await connections(), appCpuPercentSnapshot: usage[0], appRssKiB: usage[1], expected429: 0, unexpectedErrors: 0, paidCalls: 0 }))
}
finally {
  server.stop()
  await pool.end()
  // Draft history references these actors. The disposable stack is removed by the gate.
}
