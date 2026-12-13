import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, expect, inject, it } from 'vitest'
import { sha256 } from '../../server/services/source-validation'
import { MAX_PDF_BYTES } from '../../shared/schemas/clinical'
import type { InsuranceRecord } from '../../shared/types/insurance'
import type { ApiResponse } from '../../shared/types/api'
import type { ClinicalUpload } from '../../shared/types/clinical'
import type { DashboardMetrics } from '../../shared/types/domain'
import { type StaffKey, sessionCookieFor, setupClient, signInAs } from './helpers/clients'

const file = (name: string) => readFileSync(`data/synthetic-insurance/${name}.pdf`)
const cedar = file('cedar')
const setup = setupClient()
const base = inject('apiBaseUrl')
const cookies: Partial<Record<StaffKey, string>> = {}
let patient: string
let otherPatient: string

beforeAll(async () => {
  for (const role of ['admin_staff', 'practice_admin', 'assistant', 'inactive'] as const) cookies[role] = await sessionCookieFor(role)
  const rows = await setup.from('patients').select('id').in('patient_code', ['DEMO-P001', 'DEMO-P002']).order('patient_code')
  expect(rows.data).toHaveLength(2)
  patient = rows.data![0]!.id
  otherPatient = rows.data![1]!.id
})

async function api<T>(path: string, actor?: StaffKey, body?: Record<string, unknown>, origin = base) {
  const response = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(actor ? { cookie: cookies[actor]! } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const envelope: ApiResponse<T> = await response.json()
  expect(envelope.requestId).toBeTruthy()
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  return { status: response.status, data: envelope.success ? envelope.data : undefined, envelope }
}

const uploadPath = '/api/documents/upload-url'
const completePath = '/api/documents/complete'
const extractPath = '/api/insurance/extract'
function uploadBody(bytes: Buffer) {
  return { patientId: patient, documentType: 'insurance_pdf', filename: 'synthetic.pdf',
    mimeType: 'application/pdf', sizeBytes: bytes.length, checksum: sha256(bytes) }
}

async function reserve(bytes = cedar, origin = base, actor: StaffKey = 'admin_staff') {
  const response = await api<ClinicalUpload>(uploadPath, actor, uploadBody(bytes), origin)
  expect(response.status).toBe(201)
  expect(response.data?.requiredHeaders['content-type']).toBe('application/pdf')
  return response.data!
}

async function put(upload: ClinicalUpload, bytes = cedar, origin = base) {
  return await fetch(new URL(upload.uploadUrl, origin), { method: 'PUT', headers: upload.requiredHeaders, body: Uint8Array.from(bytes) })
}

async function verified(bytes = cedar, origin = base, actor: StaffKey = 'admin_staff') {
  const upload = await reserve(bytes, origin, actor)
  expect((await put(upload, bytes, origin)).status).toBe(200)
  expect((await api(completePath, actor, { documentId: upload.documentId }, origin)).status).toBe(200)
  return upload
}

it('creates one persisted pending-review Cedar record under concurrent submission and replays the result', async () => {
  const metricsPath = '/api/dashboard/metrics'
  const roles = ['admin_staff', 'practice_admin', 'assistant'] as const
  const metrics = () => Promise.all(roles.map(async (role) => {
    const response = await api<DashboardMetrics>(metricsPath, role)
    expect(response.status).toBe(200)
    return response.data!
  }))
  const before = await metrics()
  const upload = await reserve()
  expect(await metrics()).toEqual(before.map((stats, index) => ({
    ...stats, documentsInProgress: stats.documentsInProgress + Number(roles[index] !== 'assistant'),
  })))
  expect((await put(upload)).status).toBe(200)
  expect((await api(completePath, 'admin_staff', { documentId: upload.documentId })).status).toBe(200)
  expect(await metrics()).toEqual(before)
  const body = { patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID() }
  const outcomes = await Promise.all(Array.from({ length: 4 }, () => api<InsuranceRecord>(extractPath, 'admin_staff', body)))
  const successes = outcomes.filter(item => item.status === 201)
  expect(successes).toHaveLength(1)
  expect(outcomes.every(item => [200, 201, 409].includes(item.status))).toBe(true)
  const record = successes[0]!.data!
  expect(record).toMatchObject({ status: 'pending_review', provider: 'mock', requiresReview: true, draft: {
    provider: 'Cedar Demo Dental Benefits', memberId: 'DEMO-MEMBER-001', waitingPeriod: null,
    inNetwork: { annualMaximumCents: 150000, orthodonticPct: null }, outOfNetwork: { annualMaximumCents: 100000 },
  } })
  expect(record.evidence['inNetwork.annualMaximumCents']?.[0]).toMatchObject({ page: 1, quote: 'In-network annual maximum: $1,500' })
  const replay = await api<InsuranceRecord>(extractPath, 'admin_staff', body)
  expect(replay).toMatchObject({ status: 200, data: { id: record.id } })
  const other = await verified(file('tiers'))
  expect((await api(extractPath, 'admin_staff', { ...body, documentId: other.documentId })).status).toBe(409)
  expect((await api(extractPath, 'admin_staff', { ...body, patientId: otherPatient })).status).toBe(404)
  const workflows = await setup.from('workflows').select('id,status,attempt_count,document_id').eq('idempotency_key', body.idempotencyKey)
  expect(workflows.data).toEqual([{ id: record.workflowId, status: 'pending_review', attempt_count: 1, document_id: upload.documentId }])
  const runs = await setup.from('ai_runs').select('schema_version,prompt_version,provider,model_id,input_tokens,latency_ms,status').eq('workflow_id', record.workflowId)
  expect(runs.data).toEqual([{ schema_version: 'insurance-v1', prompt_version: 'insurance-source-v2', provider: 'mock',
    model_id: 'synthetic-insurance-v1', input_tokens: null, latency_ms: expect.any(Number), status: 'succeeded' }])
  const rows = await setup.from('insurance_records').select('id,reviewed_data').eq('workflow_id', record.workflowId)
  expect(rows.data).toEqual([{ id: record.id, reviewed_data: null }])
  expect((await api<{ items: InsuranceRecord[] }>(`/api/insurance?patientId=${patient}&status=pending_review`, 'practice_admin')).data?.items)
    .toEqual(expect.arrayContaining([expect.objectContaining({ id: record.id, patientCode: 'DEMO-P001' })]))
  const detail = await api<InsuranceRecord>(`/api/insurance/${record.id}`, 'practice_admin')
  expect(detail.data?.draft).toEqual(record.draft)
  const source = await api<{ pages: { page: number, text: string }[] }>(`/api/insurance/${record.id}/source`, 'practice_admin')
  expect(source.data?.pages[0]?.text).toContain('In-network annual maximum: $1,500')
  expect((await api(`/api/insurance/${record.id}/source`, 'assistant')).status).toBe(403)
  expect(await metrics()).toEqual(before.map((stats, index) => ({
    ...stats, pendingReviews: stats.pendingReviews + Number(roles[index] !== 'assistant'),
  })))
})

it('rejects wrong checksums and repeat PUTs and retains the verified version', async () => {
  const upload = await reserve()
  const wrongContent = Buffer.from(cedar)
  wrongContent[0] = 0
  expect((await put(upload, wrongContent)).status).toBe(422)
  expect((await put(upload)).status).toBe(200)
  expect((await api(completePath, 'practice_admin', { documentId: upload.documentId })).status).toBe(404)
  const pending = await api(extractPath, 'admin_staff', { patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID() })
  expect(pending.status).toBe(409)
  expect((await api(completePath, 'admin_staff', { documentId: upload.documentId })).status).toBe(200)
  const version = async () => (await setup.from('documents').select('object_version').eq('id', upload.documentId).single()).data?.object_version
  const original = await version()
  expect(original).toBeTruthy()
  expect((await put(upload)).status).toBe(412)
  expect((await api(completePath, 'admin_staff', { documentId: upload.documentId })).status).toBe(200)
  expect(await version()).toBe(original)
  const path = `/api/documents/${upload.documentId}/download-url`
  const signed = await api<{ downloadUrl: string }>(path, 'practice_admin')
  const response = await fetch(new URL(signed.data!.downloadUrl, base))
  expect(response.headers.get('content-type')).toBe('application/pdf')
  expect(sha256(Buffer.from(await response.arrayBuffer()))).toBe(sha256(cedar))
  expect((await api(path, 'assistant')).status).toBe(404)
  expect(JSON.stringify(await api(`/api/documents/${upload.documentId}`, 'admin_staff'))).not.toContain(original)
})

it.each(['malformed', 'image-only', 'encrypted', 'encrypted-empty-password', 'excess-pages', 'excess-text'])(
  'rejects %s PDF before creating a workflow or AI run', async (name) => {
    const bytes = file(name)
    const upload = await reserve(bytes)
    expect((await put(upload, bytes)).status).toBe(200)
    expect((await api(completePath, 'admin_staff', { documentId: upload.documentId })).status).toBe(name.startsWith('excess') ? 413 : 422)
    expect((await api(extractPath, 'admin_staff', { patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID() })).status).toBe(409)
    const workflows = await setup.from('workflows').select('id').eq('document_id', upload.documentId)
    expect(workflows.data).toEqual([])
  },
)

it('checks declared MIME and byte limits and rejects an oversized actual PUT', async () => {
  const body = uploadBody(cedar)
  expect((await api(uploadPath, 'admin_staff', { ...body, sizeBytes: MAX_PDF_BYTES + 1 })).status).toBe(413)
  expect((await api(uploadPath, 'admin_staff', { ...body, mimeType: 'text/plain' })).status).toBe(415)
  const ticket = await reserve()
  expect((await put(ticket, Buffer.alloc(cedar.length + 1))).status).toBe(413)
  expect((await put(ticket, cedar.subarray(1))).status).toBe(422)
  expect((await put(ticket)).status).toBe(200)
})

it('enforces auth and category RLS using real staff JWTs and blocks trusted writes', async () => {
  expect((await api('/api/dashboard/metrics')).status).toBe(401)
  expect((await api('/api/dashboard/metrics', 'inactive')).status).toBe(403)
  const upload = await verified(cedar, base, 'practice_admin')
  for (const [role, status] of [[undefined, 401], ['assistant', 403], ['inactive', 403]] as const) {
    expect((await api('/api/insurance', role)).status).toBe(status)
    expect((await api(extractPath, role, {})).status).toBe(status)
    expect((await api(uploadPath, role, uploadBody(cedar))).status).toBe(status)
  }
  const admin = await signInAs('admin_staff')
  const assistant = await signInAs('assistant')
  expect((await admin.from('documents').select('id').eq('id', upload.documentId)).data).toEqual([{ id: upload.documentId }])
  expect((await assistant.from('documents').select('id').eq('id', upload.documentId)).data).toEqual([])
  const result = (await api<InsuranceRecord>(extractPath, 'practice_admin', { patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID() })).data!
  expect((await admin.from('insurance_records').select('id').eq('id', result.id)).data).toEqual([{ id: result.id }])
  expect((await assistant.from('insurance_records').select('id').eq('id', result.id)).data).toEqual([])
  const writes = await Promise.all([
    admin.from('documents').update({ upload_status: 'verified', object_version: 'forged' }).eq('id', upload.documentId),
    admin.from('workflows').update({ status: 'approved' }).eq('id', result.workflowId),
    admin.from('insurance_records').update({ reviewed_data: {} }).eq('id', result.id),
    admin.from('insurance_records').insert({ workflow_id: result.workflowId, extracted_data: {} }),
    admin.from('documents').select('object_key,object_version').eq('id', upload.documentId),
  ])
  for (const write of writes) expect(write.error?.code).toBe('42501')
})

it.each([['timeout', 504, 'TIMEOUT'], ['malformed', 502, 'PROVIDER_FAILURE'], ['failure', 502, 'PROVIDER_FAILURE']] as const)(
  '%s leaves a failed workflow and run without finalizing a record', async (scenario, status, code) => {
    const origin = inject('failureApiUrls')[scenario]
    const upload = await verified(cedar, origin)
    const input = { patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID() }
    const response = await api(extractPath, 'admin_staff', input, origin)
    expect(response).toMatchObject({ status, envelope: { success: false, error: { code } } })
    expect((await api(extractPath, 'admin_staff', input, origin)).status).toBe(409)
    const flow = (await setup.from('workflows').select('id,status,error_code,attempt_count').eq('idempotency_key', input.idempotencyKey).single()).data!
    expect(flow).toMatchObject({ status: 'failed', error_code: code, attempt_count: 1 })
    expect((await setup.from('ai_runs').select('status,error_code').eq('workflow_id', flow.id)).data).toEqual([{ status: 'failed', error_code: code }])
    expect((await setup.from('insurance_records').select('id').eq('workflow_id', flow.id)).data).toEqual([])
  },
)

it('retries a transient provider failure once and persists the actual two attempts', async () => {
  const origin = inject('insuranceTransientUrl')
  const upload = await verified(file('zero'), origin)
  const body = { patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID() }
  const response = await api<InsuranceRecord>(extractPath, 'admin_staff', body, origin)
  expect(response).toMatchObject({ status: 201, data: { draft: { exclusions: [], outOfNetwork: { preventivePct: 0 } } } })
  expect((await setup.from('workflows').select('attempt_count').eq('idempotency_key', body.idempotencyKey).single()).data?.attempt_count).toBe(2)
})

it('persists the visual network tiers when the PDF draws the right cell first', async () => {
  const upload = await verified(file('tier-draw-order'), base, 'practice_admin')
  const response = await api<InsuranceRecord>(extractPath, 'practice_admin', {
    patientId: patient, documentId: upload.documentId, idempotencyKey: randomUUID(),
  })
  expect(response).toMatchObject({ status: 201, data: { draft: {
    normalizationVersion: 'pdf-lines-nfkc-v2',
    inNetwork: { annualMaximumCents: 150000 }, outOfNetwork: { annualMaximumCents: 100000 },
  } } })
})
