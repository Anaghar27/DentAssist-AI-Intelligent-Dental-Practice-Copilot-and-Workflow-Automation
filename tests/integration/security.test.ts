import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, expect, inject, it } from 'vitest'
import { sessionCookieFor, setupClient } from './helpers/clients'

const origin = inject('apiBaseUrl')
const disabled = inject('inferenceDisabledUrl')
const otherOrigin = inject('insuranceTransientUrl')
const failureOrigin = inject('failureApiUrls').failure
const failureLog = inject('failureApiLog')
let cookie: string
let patientId: string

beforeAll(async () => {
  cookie = await sessionCookieFor('practice_admin')
  const { data, error } = await setupClient().from('patients').select('id').eq('patient_code', 'DEMO-P001').single()
  expect(error).toBeNull()
  patientId = data!.id
})

function post(base: string, path: string, input: object, headers?: Record<string, string>) {
  return fetch(base + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...headers }, body: JSON.stringify(input) })
}

it('rejects cross-origin and sibling-origin mutations before processing authenticated input', async () => {
  const path = '/api/clinical-notes/generate'
  const [crossSite, sibling, mismatched, nil, firstParty] = await Promise.all([
    post(origin, path, {}, { 'sec-fetch-site': 'cross-site' }),
    post(origin, path, {}, { 'sec-fetch-site': 'same-site' }),
    post(origin, path, {}, { origin: 'https://elsewhere.example.test' }),
    post(origin, path, {}, { origin: 'null' }),
    post(origin, path, {}, { origin, 'sec-fetch-site': 'same-origin' }),
  ])
  expect([crossSite.status, sibling.status, mismatched.status, nil.status, firstParty.status]).toEqual([403, 403, 403, 403, 422])
})

it('sets cache and referrer protections on authenticated HTML', async () => {
  const response = await fetch(origin + '/dashboard', { headers: { cookie }, redirect: 'manual' })
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(response.headers.get('referrer-policy')).toBe('no-referrer')
})

it('enforces a response-specific hydration policy without blanket unsafe allowances', async () => {
  for (const path of ['/login', '/not-a-real-route']) {
    const response = await fetch(origin + path, { headers: { accept: 'text/html' } })
    expect(response.status).toBe(path === '/login' ? 200 : 404)
    const policy = response.headers.get('content-security-policy')
    expect(policy).toContain('frame-ancestors \'none\'')
    expect(policy).toContain('script-src \'self\' \'sha256-')
    expect(policy).not.toMatch(/unsafe-|report-uri|report-to/)
    expect(response.headers.get('content-security-policy-report-only')).toBeNull()
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  }
})

it('rejects oversized knowledge bodies and malformed UTF-8 before retrieving or generating', async () => {
  const path = origin + '/api/knowledge/query'
  const request = (body: BodyInit) => fetch(path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body })
  const oversized = await request(JSON.stringify({ question: 'x'.repeat(4096) }))
  expect(oversized.status).toBe(413)
  const malformed = await request(new Uint8Array([
    ...Buffer.from('{"question":"What is dry mouth? '), 0xff, ...Buffer.from('"}'),
  ]))
  expect(malformed.status).toBe(400)
  expect(await malformed.json()).toMatchObject({ error: { code: 'BAD_REQUEST' } })
})

it('records a safe request-correlated failure and healthy recovery on another process', async () => {
  const marker = 'Synthetic log marker'
  const failed = await post(failureOrigin, '/api/knowledge/query?marker=' + encodeURIComponent(marker), { question: 'What is dry mouth?' },
    { 'x-synthetic-log-marker': marker })
  const body = await failed.json()
  expect(failed.status).toBe(503)
  expect(body.requestId).toBe(failed.headers.get('x-request-id'))
  expect(body.error).toEqual({ code: 'UNAVAILABLE', message: 'Knowledge inference could not complete.' })
  const line = readFileSync(failureLog, 'utf8').split('\n').find(record => record.includes(body.requestId))!
  expect(JSON.parse(line)).toEqual({ event: 'api.failure', requestId: body.requestId, category: 'knowledge',
    status: 503, code: 'UNAVAILABLE', durationMs: expect.any(Number) })
  expect(line).not.toContain(marker)
  expect(line).not.toContain('What is dry mouth')
  expect((await post(origin, '/api/knowledge/query', { question: 'What is dry mouth?' })).status).toBe(200)
})

it('blocks both OpenAI routes before reserving a workflow when live inference is disabled', async () => {
  const clinicalKey = randomUUID()
  const insuranceKey = randomUUID()
  const [clinical, insurance] = await Promise.all([
    post(disabled, '/api/clinical-notes/generate', { patientId, transcript: 'Synthetic fixture only.', idempotencyKey: clinicalKey }),
    post(disabled, '/api/insurance/extract', { patientId, documentId: randomUUID(), idempotencyKey: insuranceKey }),
  ])
  for (const response of [clinical, insurance]) {
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ error: { code: 'UNAVAILABLE', message: 'Live inference is disabled.' } })
  }
  const persisted = await setupClient().from('workflows').select('id').in('idempotency_key', [clinicalKey, insuranceKey])
  expect(persisted).toMatchObject({ data: [], error: null })
})

it('shares a signed-upload quota across two built application processes', async () => {
  const remainingMs = 60_000 - Date.now() % 60_000
  if (remainingMs < 8000) await new Promise(resolve => setTimeout(resolve, remainingMs + 100))
  const body = { patientId, documentType: 'clinical_transcript', filename: 'quota-fixture.txt',
    mimeType: 'text/plain', sizeBytes: 8, checksum: 'a'.repeat(64) }
  const results = []
  for (const processOrigin of [origin, otherOrigin]) {
    const batch = await Promise.all(Array.from({ length: 15 }, () => post(processOrigin, '/api/documents/upload-url', body)))
    results.push(...batch.map(response => response.status))
  }
  expect(results).toEqual(Array(30).fill(201))
  expect((await post(otherOrigin, '/api/documents/upload-url', body)).status).toBe(429)
}, 20_000)
