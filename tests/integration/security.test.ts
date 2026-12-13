import { randomUUID } from 'node:crypto'
import { beforeAll, expect, inject, it } from 'vitest'
import { sessionCookieFor, setupClient } from './helpers/clients'

const origin = inject('apiBaseUrl')
const disabled = inject('inferenceDisabledUrl')
const otherOrigin = inject('insuranceTransientUrl')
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
