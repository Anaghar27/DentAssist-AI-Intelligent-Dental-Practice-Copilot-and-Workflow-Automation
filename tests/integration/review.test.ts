import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, expect, inject, it } from 'vitest'
import { sha256 } from '../../server/services/source-validation'
import { insuranceReviewValues } from '../../shared/schemas/insurance'
import { clinicalReviewValues } from '../../shared/schemas/review'
import type { ApiResponse } from '../../shared/types/api'
import type { ClinicalNote, ClinicalUpload } from '../../shared/types/clinical'
import type { Json } from '../../shared/types/database'
import type { InsuranceRecord } from '../../shared/types/insurance'
import type { AuditItem, DashboardStats, ReviewResult, WorkflowList } from '../../shared/types/review'
import { anonClient, type Client, sessionCookieFor, setupClient, signInAs, type StaffKey, userIdOf } from './helpers/clients'

const base = inject('apiBaseUrl')
const setup = setupClient()
const roles = ['dentist', 'assistant', 'admin_staff', 'practice_admin', 'inactive', 'no_profile'] as const
const cookies = {} as Record<StaffKey, string>
const clients = {} as Record<StaffKey, Client>
const transcript = readFileSync('data/synthetic-transcripts/clinical-001.txt', 'utf8')
const cedar = readFileSync('data/synthetic-insurance/cedar.pdf')
let patientId: string

beforeAll(async () => {
  for (const role of roles) {
    cookies[role] = await sessionCookieFor(role)
    clients[role] = await signInAs(role)
  }
  const { data, error } = await setup.from('patients').select('id').eq('patient_code', 'DEMO-P001').single()
  expect(error).toBeNull()
  patientId = data!.id
})

async function api<T>(path: string, actor?: StaffKey, method = 'GET', body?: object) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(actor && { cookie: cookies[actor] }), ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  const envelope: ApiResponse<T> = await response.json()
  expect(envelope.requestId).toBeTruthy()
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  return { status: response.status, data: envelope.success ? envelope.data : undefined }
}

async function clinical() {
  const reply = await api<ClinicalNote>('/api/clinical-notes/generate', 'assistant', 'POST', {
    patientId, transcript, idempotencyKey: randomUUID(),
  })
  expect(reply.status).toBe(201)
  return reply.data!
}

async function insurance(actor: 'admin_staff' | 'practice_admin', bytes = cedar, reuse?: string) {
  let documentId = reuse
  if (!documentId) {
    const upload = await api<ClinicalUpload>('/api/documents/upload-url', actor, 'POST', {
      patientId, documentType: 'insurance_pdf', filename: 'm4-synthetic.pdf',
      mimeType: 'application/pdf', sizeBytes: bytes.length, checksum: sha256(bytes),
    })
    expect(upload.status).toBe(201)
    expect((await fetch(new URL(upload.data!.uploadUrl, base), {
      method: 'PUT', headers: upload.data!.requiredHeaders, body: new Uint8Array(bytes),
    })).status).toBe(200)
    documentId = upload.data!.documentId
    expect((await api('/api/documents/complete', actor, 'POST', { documentId })).status).toBe(200)
  }
  const reply = await api<InsuranceRecord>('/api/insurance/extract', actor, 'POST', {
    patientId, documentId, idempotencyKey: randomUUID(),
  })
  expect(reply.status).toBe(201)
  return reply.data!
}

function decision(expectedVersion: number, action: string, warnings: { code: string, severity?: string }[] = [], comment?: string) {
  return {
    expectedVersion, decision: action, comment,
    acknowledgedWarnings: [...new Set(warnings.filter(warning => warning.severity !== 'blocking').map(warning => warning.code))],
  }
}

function correction<Payload extends object>(expectedVersion: number, payload: Payload, intent = 'save') {
  return { expectedVersion, payload, intent, correctionReason: 'Synthetic source reviewed at the cited section.' }
}

async function boundSource(id: string) {
  const { data, error } = await setup.from('documents').select('object_key,object_version,checksum,verified_at').eq('id', id).single()
  expect(error).toBeNull()
  expect(data?.object_version).toBeTruthy()
  return data
}

async function auditRows(workflowId: string) {
  const { data, error } = await setup.from('audit_logs').select('*').eq('resource_id', workflowId).order('new_version')
  expect(error).toBeNull()
  return data!
}

it('dentist saves and approves the exact corrected SOAP snapshot with immutable provenance', async () => {
  const original = await clinical()
  const path = `/api/clinical-notes/${original.id}`
  const source = await boundSource(original.documentId)
  const payload = clinicalReviewValues(original.generatedNote!)
  payload.plan = ['Synthetic follow-up discussed with demo patient.']
  expect((await api<ReviewResult>(path, 'dentist', 'PATCH', correction(1, payload))).data)
    .toEqual({ id: original.id, status: 'pending_review', version: 2 })
  expect((await api(path + '/review', 'dentist', 'POST', decision(2, 'approve'))).status).toBe(422)
  const approve = await api<ReviewResult>(path + '/review', 'dentist', 'POST', decision(2, 'approve', original.warnings, 'Synthetic decision comment.'))
  expect(approve.data).toEqual({ id: original.id, status: 'approved', version: 3 })
  const detail = (await api<ClinicalNote>(path, 'assistant')).data!
  expect(detail.review.approved).toEqual(payload)
  expect(detail.requiresReview).toBe(false)
  expect(detail.review.approval).toMatchObject({ actorId: await userIdOf(clients.dentist), version: 3, previousVersion: 2 })
  expect(detail.review.history.map(event => event.action)).toEqual(['approve', 'save'])
  expect(detail.generatedNote).toEqual(original.generatedNote)
  expect(detail.evidence).toEqual(original.evidence)
  expect(detail.warnings).toEqual(original.warnings)
  expect(await boundSource(original.documentId)).toEqual(source)
  const runs = await setup.from('ai_runs').select('status').eq('workflow_id', original.workflowId)
  expect(runs.data).toEqual([{ status: 'succeeded' }])
  const audit = await auditRows(original.workflowId)
  expect(audit.map(row => row.action)).toEqual(['review.edited', 'review.approved'])
  expect(JSON.stringify(audit)).not.toMatch(/Synthetic decision comment|Synthetic source reviewed|Synthetic follow-up/)
  expect((await api(path, 'dentist', 'PATCH', correction(3, payload))).status).toBe(409)
})

for (const actor of ['admin_staff', 'practice_admin'] as const) {
  it(`${actor} reviews Cedar with separate tiers, USD, and nullable fields`, async () => {
    const original = await insurance(actor)
    const source = await boundSource(original.documentId)
    const path = `/api/insurance/${original.id}`
    const payload = insuranceReviewValues(original.draft!)
    if (actor === 'admin_staff') {
      expect((await clients.dentist.rpc('mutate_review', { category: 'insurance', result_id: original.id,
        request: { expectedVersion: 1, decision: 'approve' } })).error?.code).toBe('42501')
      expect((await api(path, 'dentist')).status).toBe(403)
    }
    expect(payload).toMatchObject({ currency: 'USD', waitingPeriod: null, inNetwork: { annualMaximumCents: 150000 }, outOfNetwork: { annualMaximumCents: 100000 } })
    payload.inNetwork = { ...payload.inNetwork, basicPct: 0 }
    expect((await api<ReviewResult>(path, actor, 'PATCH', correction(1, payload))).status).toBe(200)
    expect((await api<ReviewResult>(path + '/review', actor, 'POST', decision(2, 'approve', original.warnings))).data?.status).toBe('approved')
    const detail = (await api<InsuranceRecord>(path, 'admin_staff')).data!
    expect(detail.review.approved).toEqual(payload)
    expect(detail.review.approval?.actorId).toBe(await userIdOf(clients[actor]))
    expect(detail.draft).toEqual(original.draft)
    expect(detail.evidence).toEqual(original.evidence)
    expect(detail.warnings).toEqual(original.warnings)
    expect(await boundSource(original.documentId)).toEqual(source)
  })
}

it('requires reasons and explicit resubmission, rejects terminal edits and never finalizes rejected output', async () => {
  const item = await clinical()
  const payload = clinicalReviewValues(item.generatedNote!)
  const path = `/api/clinical-notes/${item.id}`
  expect((await api(path, 'dentist', 'PATCH', correction(1, payload, 'resubmit'))).status).toBe(409)
  expect((await api(path + '/review', 'dentist', 'POST', decision(1, 'request_revision'))).status).toBe(422)
  expect((await api<ReviewResult>(path + '/review', 'dentist', 'POST', decision(1, 'request_revision', [], 'Verify source wording.'))).data?.status).toBe('needs_revision')
  expect((await api(path + '/review', 'dentist', 'POST', decision(2, 'approve', item.warnings))).status).toBe(409)
  expect((await api<ReviewResult>(path, 'dentist', 'PATCH', correction(2, payload))).data?.status).toBe('needs_revision')
  expect((await api<ReviewResult>(path, 'dentist', 'PATCH', correction(3, payload, 'resubmit'))).data?.status).toBe('pending_review')
  expect((await api(path + '/review', 'dentist', 'POST', decision(4, 'reject'))).status).toBe(422)
  expect((await api<ReviewResult>(path + '/review', 'dentist', 'POST', decision(4, 'reject', [], 'Source does not substantiate draft.'))).data?.status).toBe('rejected')
  expect((await api(path, 'dentist', 'PATCH', correction(5, payload))).status).toBe(409)
  const detail = (await api<ClinicalNote>(path, 'practice_admin')).data!
  expect(detail).toMatchObject({ status: 'rejected', version: 5, requiresReview: true, review: { approved: null } })
  expect(detail.review.history.map(row => row.action)).toEqual(['reject', 'resubmit', 'save', 'request_revision'])
})

it('blocks unresolved insurance identifiers and allows an explicit saved source correction', async () => {
  const item = await insurance('admin_staff', readFileSync('data/synthetic-insurance/missing.pdf'))
  const path = `/api/insurance/${item.id}`
  const payload = insuranceReviewValues(item.draft!)
  expect(item.warnings.some(warning => warning.code === 'MISSING_IDENTIFIER' && warning.severity === 'blocking')).toBe(true)
  expect((await api(path + '/review', 'admin_staff', 'POST', decision(1, 'approve', item.warnings))).status).toBe(422)
  // The separate synthetic source reference simulates an authorized staff correction.
  payload.memberId ??= 'DEMO-MEMBER-M4'
  payload.groupNumber ??= 'DEMO-GROUP-M4'
  expect((await api(path, 'admin_staff', 'PATCH', correction(1, payload))).status).toBe(200)
  expect((await api(path + '/review', 'admin_staff', 'POST', decision(2, 'approve', item.warnings))).status).toBe(200)
})

it('denies cross-role reads and decisions, forged identities and ordinary table mutations', async () => {
  const item = await clinical()
  const path = `/api/clinical-notes/${item.id}`
  for (const actor of ['assistant', 'practice_admin', 'admin_staff', 'inactive', 'no_profile', undefined] as const) {
    expect((await api(path + '/review', actor, 'POST', decision(1, 'approve'))).status).toBe(actor ? 403 : 401)
    const { error } = await (actor ? clients[actor] : anonClient()).rpc('mutate_review', {
      category: 'clinical', result_id: item.id, request: { expectedVersion: 1, decision: 'approve' },
    })
    expect(error).toBeTruthy()
    if (actor) expect(error?.code).toBe('42501')
  }
  expect((await api(path, 'admin_staff')).status).toBe(403)
  expect((await api(`/api/clinical-notes/${randomUUID()}/review`, 'dentist', 'POST', decision(1, 'approve'))).status).toBe(404)
  expect((await api(`/api/insurance/${item.id}/review`, 'dentist', 'POST', decision(1, 'approve'))).status).toBe(403)
  expect((await api('/api/workflows?type=insurance', 'dentist')).status).toBe(403)
  expect((await api('/api/audit', 'dentist')).status).toBe(403)
  expect((await api(path + '/review', 'dentist', 'POST', { ...decision(1, 'approve'), reviewerId: randomUUID() })).status).toBe(400)
  const { dentist } = clients
  const attempts = await Promise.all([
    dentist.from('clinical_notes').update({ reviewed_note: {} }).eq('id', item.id),
    dentist.from('insurance_records').update({ reviewed_data: {} }).eq('id', item.id),
    dentist.from('documents').update({ upload_status: 'rejected' }).eq('id', item.documentId),
    dentist.from('workflows').update({ status: 'approved' }).eq('id', item.workflowId),
    dentist.from('reviews').insert({ workflow_id: item.workflowId, reviewer_id: await userIdOf(dentist),
      decision: 'approve', previous_version: 1, resulting_version: 2, reviewed_snapshot: {} }),
    dentist.from('audit_logs').insert({ action: 'review.approved', resource_type: 'workflow', resource_id: item.workflowId }),
  ])
  expect(attempts.map(result => result.error?.code)).toEqual(Array(6).fill('42501'))
  const direct = (request: Json) =>
    dentist.rpc('mutate_review', { category: 'clinical', result_id: item.id, request })
  const payload = clinicalReviewValues(item.generatedNote!)
  expect((await direct({ ...correction(1, payload), reviewerId: randomUUID() })).error?.code).toBe('22023')
  expect((await direct(correction(1, { ...payload, subjective: { ...payload.subjective, injected: true } }))).error?.code).toBe('22023')
  expect((await direct(correction(1, payload))).data).toMatchObject({ status: 'pending_review', version: 2 })
  expect((await direct(correction(1, payload))).error?.code).toBe('55000')
})

it('serializes same-version decisions and rejects stale saves without duplicate history or audit', async () => {
  const item = await clinical()
  const path = `/api/clinical-notes/${item.id}`
  const call = () => api(path + '/review', 'dentist', 'POST', decision(1, 'approve', item.warnings))
  expect((await Promise.all([call(), call()])).map(response => response.status).sort()).toEqual([200, 409])
  expect((await api(path, 'dentist', 'PATCH', correction(1, clinicalReviewValues(item.generatedNote!)))).status).toBe(409)
  const detail = (await api<ClinicalNote>(path, 'dentist')).data!
  expect(detail).toMatchObject({ status: 'approved', version: 2 })
  expect(detail.review.approved).toEqual(clinicalReviewValues(item.generatedNote!))
  expect(detail.review.history).toHaveLength(1)
  expect(await auditRows(item.workflowId)).toHaveLength(1)
  const audit = (await api<{ items: AuditItem[] }>('/api/audit', 'practice_admin')).data!
  expect(audit.items).toEqual(expect.arrayContaining([expect.objectContaining({ resourceId: item.workflowId, type: 'clinical', action: 'review.approved' })]))
})

it('matches independently gathered data for all four dashboard roles and deduplicates repeated source IDs', async () => {
  const original = await insurance('admin_staff')
  await insurance('admin_staff', cedar, original.documentId)
  const [flows, notes, records, docs, reviews] = await Promise.all([
    setup.from('workflows').select('id,status,workflow_type,version,document_id,updated_at').order('updated_at', { ascending: false }).order('id', { ascending: false }),
    setup.from('clinical_notes').select('workflow_id'),
    setup.from('insurance_records').select('workflow_id'),
    setup.from('documents').select('id').eq('upload_status', 'verified'),
    setup.from('reviews').select('id,workflow_id,resulting_version,decision,edit_intent,created_at'),
  ])
  expect([flows.error, notes.error, records.error, docs.error, reviews.error]).toEqual(Array(5).fill(null))
  const resultIds = new Set([...notes.data!, ...records.data!].map(row => row.workflow_id))
  const verified = new Set(docs.data!.map(row => row.id))
  const approvalVersions = new Set(reviews.data!.filter(row => row.decision === 'approve').map(row => `${row.workflow_id}:${row.resulting_version}`))
  for (const actor of ['dentist', 'assistant', 'admin_staff', 'practice_admin'] as const) {
    const visible = flows.data!.filter(row => actor === 'practice_admin'
      || row.workflow_type === (actor === 'admin_staff' ? 'insurance' : 'clinical'))
    const count = (status: string) => visible.filter(row => row.status === status).length
    const stats = (await api<DashboardStats>('/api/dashboard/stats', actor)).data!
    expect(stats).toMatchObject({
      documentsProcessed: new Set(visible.filter(row => resultIds.has(row.id) && verified.has(row.document_id)
        && ['pending_review', 'needs_revision', 'approved', 'rejected'].includes(row.status)).map(row => row.document_id)).size,
      approvedOutputs: visible.filter(row => row.status === 'approved' && approvalVersions.has(`${row.id}:${row.version}`)).length,
      pendingReviews: count('pending_review'), needsRevision: count('needs_revision'), failures: count('failed'),
    })
    const events = visible.flatMap((workflow) => {
      const history = reviews.data!.filter(row => row.workflow_id === workflow.id && row.resulting_version <= workflow.version)
      const events = history.map(row => ({ id: row.id, time: row.created_at, action: row.decision ?? row.edit_intent }))
      if (!history.some(row => row.resulting_version === workflow.version)) {
        events.push({ id: workflow.id, time: workflow.updated_at, action: null })
      }
      return events
    }).sort((left, right) => right.time.localeCompare(left.time) || right.id.localeCompare(left.id)).slice(0, 10)
    expect(stats.activity.map(row => [row.eventId, row.action])).toEqual(events.map(event => [event.id, event.action]))
    const queue = (await api<WorkflowList>('/api/reviews/pending?pageSize=100', actor)).data!
    expect(queue.pagination.total).toBe(count('pending_review') + count('needs_revision'))
    expect(queue.items.map(row => row.id)).toEqual(visible.filter(row => ['pending_review', 'needs_revision'].includes(row.status)).map(row => row.id))
    expect(queue.items.some(row => row.resultId === original.id)).toBe(actor === 'admin_staff' || actor === 'practice_admin')
    const empty = (await api<WorkflowList>('/api/workflows?status=submitted&page=999', actor)).data!
    expect(empty.items).toEqual([])
  }
  expect((await api('/api/dashboard/stats', 'inactive')).status).toBe(403)
  expect((await api('/api/reviews/pending')).status).toBe(401)
})
