import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { sha256 } from '../../server/services/source-validation'
import { MAX_SOURCE_BYTES } from '../../shared/schemas/clinical'
import type { ClinicalNote, ClinicalUpload } from '../../shared/types/clinical'
import type { ApiResponse } from '../../shared/types/api'
import { sessionCookieFor, setupClient, signInAs, type StaffKey } from './helpers/clients'

const fixture = readFileSync('data/synthetic-transcripts/clinical-001.txt')
const cookies = {} as Record<StaffKey, string>
const setup = setupClient()
const base = inject('apiBaseUrl')
let patient: string
let otherPatient: string

beforeAll(async () => {
  for (const key of ['assistant', 'admin_staff', 'inactive', 'no_profile', 'dentist'] as const) {
    cookies[key] = await sessionCookieFor(key)
  }
  const { data, error } = await setup.from('patients').select('id,patient_code').in('patient_code', ['DEMO-P001', 'DEMO-P002']).order('patient_code')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
  patient = data![0]!.id
  otherPatient = data![1]!.id
})

async function api<T>(path: string, role?: StaffKey, body?: unknown, url = base) {
  const response = await fetch(url + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(role ? { cookie: cookies[role] } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const envelope: ApiResponse<T> = await response.json()
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(envelope.requestId).toBeTruthy()
  return { status: response.status, envelope, data: envelope.success ? envelope.data : undefined }
}

function uploadInput(bytes = fixture, overrides: Record<string, unknown> = {}) {
  return {
    patientId: patient, documentType: 'clinical_transcript', filename: 'sample.txt',
    mimeType: 'text/plain', sizeBytes: bytes.length, checksum: sha256(bytes), ...overrides,
  }
}

async function reserve(bytes = fixture, overrides: Record<string, unknown> = {}) {
  const result = await api<ClinicalUpload>('/api/documents/upload-url', 'assistant', uploadInput(bytes, overrides))
  expect(result.status).toBe(201)
  expect(result.data?.expiresInSeconds).toBe(300)
  return result.data!
}

async function put(upload: ClinicalUpload, bytes = fixture) {
  return await fetch(new URL(upload.uploadUrl, base), {
    method: 'PUT', body: new Uint8Array(bytes), headers: upload.requiredHeaders,
  })
}

describe('real local authorization and mock private storage', () => {
  it('denies anonymous, admin staff, inactive and profile-less identities', async () => {
    for (const role of [undefined, 'admin_staff', 'inactive', 'no_profile'] as const) {
      const expected = role ? 403 : 401
      expect((await api('/api/documents', role)).status).toBe(expected)
      expect((await api('/api/clinical-notes', role)).status).toBe(expected)
      expect((await api('/api/documents/upload-url', role, {})).status).toBe(expected)
      expect((await api('/api/clinical-notes/generate', role, {})).status).toBe(expected)
    }
  })

  it('binds an immutable version, authorizes download by ID, and denies replacement without changing the source', async () => {
    const upload = await reserve()
    expect(JSON.stringify(upload)).not.toContain('clinical/')
    expect(await (await put(upload)).status).toBe(200)
    expect((await api('/api/documents/complete', 'dentist', { documentId: upload.documentId })).status).toBe(404)
    const first = await api('/api/documents/complete', 'assistant', { documentId: upload.documentId })
    expect(first).toMatchObject({ status: 200, data: { uploadStatus: 'verified', sizeBytes: fixture.length } })
    const initial = await setup.from('documents').select('object_version').eq('id', upload.documentId).single()
    expect(initial.data?.object_version).toBeTruthy()

    expect((await put(upload)).status).toBe(412)
    expect((await api('/api/documents/complete', 'assistant', { documentId: upload.documentId })).status).toBe(200)
    const bound = await setup.from('documents').select('object_version').eq('id', upload.documentId).single()
    expect(bound.data).toEqual(initial.data)
    const changed = await setup.from('documents').update({ object_version: 'disallowed' }).eq('id', upload.documentId)
    expect(changed.error?.code).toBe('42501')

    const path = `/api/documents/${upload.documentId}/download-url`
    expect((await api(path)).status).toBe(401)
    expect((await api(path, 'admin_staff')).status).toBe(403)
    expect((await api(`${path}?key=untrusted`, 'assistant')).status).toBe(400)
    const signed = await api<{ downloadUrl: string }>(path, 'dentist')
    expect(signed.status).toBe(200)
    const bytes = await fetch(new URL(signed.data!.downloadUrl, base))
    expect(Buffer.from(await bytes.arrayBuffer())).toEqual(fixture)
    expect((await fetch(`${base}/api/mock-storage/${randomUUID()}`)).status).toBe(403)

    const publicDocument = await api(`/api/documents/${upload.documentId}`, 'assistant')
    expect(publicDocument.status).toBe(200)
    expect(JSON.stringify(publicDocument.data)).not.toMatch(/object_key|object_version|clinical\//)
    expect((await api('/api/clinical-notes/generate', 'assistant', {
      patientId: otherPatient, documentId: upload.documentId, idempotencyKey: randomUUID(),
    })).status).toBe(404)
    const created = await api<ClinicalNote>('/api/clinical-notes/generate', 'assistant', {
      patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID(),
    })
    expect(created.status).toBe(201)
    expect(created.data?.source.id).toBe(upload.documentId)
    expect(created.data?.generatedNote?.assessment).toBeNull()
  })

  it('rejects oversized, unsupported, invalid UTF-8, arbitrary keys and incorrect checksums', async () => {
    expect((await api('/api/documents/upload-url', 'assistant', uploadInput(fixture, { sizeBytes: MAX_SOURCE_BYTES + 1 }))).status).toBe(413)
    expect((await api('/api/documents/upload-url', 'assistant', uploadInput(fixture, { mimeType: 'application/pdf' }))).status).toBe(415)
    expect((await api('/api/documents/upload-url', 'assistant', uploadInput(fixture, { key: 'arbitrary' }))).status).toBe(422)
    expect((await api('/api/clinical-notes/generate', 'assistant', {
      patientId: patient, transcript: 'a'.repeat(20_001), idempotencyKey: randomUUID(),
    })).status).toBe(413)
    const wrongHash = await reserve()
    const altered = Buffer.from(fixture)
    altered[0] = altered[0]! ^ 1
    expect((await put(wrongHash, altered)).status).toBe(422)
    expect((await api('/api/documents/complete', 'assistant', { documentId: wrongHash.documentId })).status).toBe(409)
    const invalid = Buffer.from([0xff, 0xfe])
    const badUtf8 = await reserve(invalid)
    expect((await put(badUtf8, invalid)).status).toBe(200)
    expect((await api('/api/documents/complete', 'assistant', { documentId: badUtf8.documentId })).status).toBe(422)
    expect((await api(`/api/documents/${badUtf8.documentId}/download-url`, 'assistant')).status).toBe(404)
    const wrongLength = await reserve(fixture, { sizeBytes: fixture.length + 1 })
    expect((await put(wrongLength)).status).toBe(422)
    expect((await api('/api/documents/complete', 'assistant', { documentId: wrongLength.documentId })).status).toBe(409)
  })

  it('real user JWTs cannot read internal storage coordinates or forge protected data', async () => {
    const clinical = await signInAs('assistant')
    const admin = await signInAs('admin_staff')
    const id = (await reserve()).documentId
    const allowed = await clinical.from('documents').select('id,upload_status').eq('id', id).single()
    expect(allowed.data).toEqual({ id, upload_status: 'pending' })
    const hidden = await admin.from('documents').select('id').eq('id', id)
    expect(hidden).toMatchObject({ error: null, data: [] })
    const checks = await Promise.all([
      clinical.from('documents').select('object_key,object_version').eq('id', id),
      clinical.from('documents').update({ upload_status: 'verified', object_version: 'forged' }).eq('id', id),
      clinical.from('workflows').update({ status: 'approved' }).eq('document_id', id),
      clinical.from('clinical_notes').insert({ workflow_id: id, generated_note: {} }),
    ])
    for (const check of checks) expect(check.error?.code).toBe('42501')
    expect((await clinical.rpc('clinical_write' as never)).error).not.toBeNull()
  })
})

describe('clinical workflow with real persistence and deterministic mock AI', () => {
  it('persists one linked draft, records actual mock run metadata, and replays concurrent submissions', async () => {
    const idempotencyKey = randomUUID()
    const body = { patientId: patient, transcript: fixture.toString(), idempotencyKey }
    const start = await Promise.all(Array.from({ length: 4 }, () => api<ClinicalNote>('/api/clinical-notes/generate', 'assistant', body)))
    const successful = start.filter(result => result.status === 201)
    expect(successful).toHaveLength(1)
    expect(start.every(result => [200, 201, 409].includes(result.status))).toBe(true)
    const note = successful[0]!.data!
    expect(note).toMatchObject({ status: 'pending_review', provider: 'mock', generatedNote: { assessment: null, requiresReview: true } })
    expect(note.evidence.some(item => item.field === 'subjective.chiefComplaint')).toBe(true)
    expect((await api<ClinicalNote>('/api/clinical-notes/generate', 'assistant', body))).toMatchObject({ status: 200, data: { id: note.id } })
    expect((await api('/api/clinical-notes/generate', 'assistant', { ...body, transcript: body.transcript + '\nDifferent source' })).status).toBe(409)
    const flow = await setup.from('workflows').select('document_id,status,attempt_count').eq('idempotency_key', idempotencyKey)
    expect(flow.data).toEqual([{ document_id: note.source.id, status: 'pending_review', attempt_count: 1 }])
    const run = await setup.from('ai_runs').select('provider,model_id,prompt_version,status,latency_ms,input_tokens,output_tokens')
      .eq('workflow_id', note.workflowId).single()
    expect(run.data).toMatchObject({
      provider: 'mock', model_id: 'synthetic-soap-v1', prompt_version: 'soap-extractive-v1', status: 'succeeded',
      latency_ms: expect.any(Number), input_tokens: null, output_tokens: null,
    })
    expect((await api(`/api/clinical-notes/${note.id}`, 'dentist')).status).toBe(200)
    expect((await api(`/api/clinical-notes?patientId=${patient}&status=pending_review`, 'assistant')).status).toBe(200)
  })

  it.each([['malformed', 502, 'PROVIDER_FAILURE'], ['timeout', 504, 'TIMEOUT'], ['failure', 502, 'PROVIDER_FAILURE']] as const)(
    '%s persists failure without a finalized note',
    async (scenario, status, code) => {
      const idempotencyKey = randomUUID()
      const input = { patientId: patient, transcript: fixture.toString(), idempotencyKey }
      const response = await api('/api/clinical-notes/generate', 'assistant', input, inject('failureApiUrls')[scenario])
      expect(response).toMatchObject({ status, envelope: { success: false, error: { code } } })
      expect((await api('/api/clinical-notes/generate', 'assistant', input)).status).toBe(409)
      const flow = await setup.from('workflows').select('id,status,error_code,attempt_count').eq('idempotency_key', idempotencyKey).single()
      expect(flow.data).toMatchObject({ status: 'failed', error_code: code, attempt_count: 1 })
      const run = await setup.from('ai_runs').select('status,error_code').eq('workflow_id', flow.data!.id).single()
      expect(run.data).toEqual({ status: 'failed', error_code: code })
      const note = await setup.from('clinical_notes').select('id').eq('workflow_id', flow.data!.id)
      expect(note).toMatchObject({ error: null, data: [] })
    },
  )
})
