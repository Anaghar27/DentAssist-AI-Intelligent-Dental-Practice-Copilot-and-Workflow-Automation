import { randomUUID } from 'node:crypto'
import { createServerClient } from '@supabase/ssr'
import { Pool } from 'pg'
import { describe, expect, inject, it } from 'vitest'
import { assertLoopbackUrl, getLocalSupabase } from '../../scripts/lib/local-supabase'
import type { ClinicalNote } from '../../shared/types/clinical'
import type { InsuranceRecord } from '../../shared/types/insurance'
import type { Database } from '../../shared/types/database'
import { clinicalReviewValues } from '../../shared/schemas/review'
import { insuranceReviewValues } from '../../shared/schemas/insurance'
import { sessionCookieFor } from './helpers/clients'

describe.runIf(process.env.DENTASSIST_TEST_DEMO === '1')('isolated public demo with real local Auth', () => {
  const local = getLocalSupabase()

  async function visitor(role: 'dentist' | 'practice_admin') {
    const cookies = new Map<string, string>()
    const client = createServerClient<Database>(local.apiUrl, local.publishableKey, {
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: values => values.forEach(({ name, value }) => value ? cookies.set(name, value) : cookies.delete(name)),
      },
    })
    const { data, error } = await client.auth.signInAnonymously()
    expect(error).toBeNull()
    const id = data.user!.id
    const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ')
    async function api(path: string, body?: object, method = body ? 'POST' : 'GET', base = inject('demoApiUrl')) {
      return fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    }
    expect((await api('/api/demo/session', { role })).status).toBe(200)
    const patients = await client.from('patients').select('id,patient_code')
    expect(patients.error).toBeNull()
    expect(patients.data).toHaveLength(1)
    const patientId = patients.data![0]!.id
    expect(patients.data![0]!.patient_code).toMatch(/^DEMO-P\d{3}$/)
    return { client, id, api, patientId }
  }

  it('limits direct JWT and app reads to a visitor workspace, completes both reviews, and expires then purges only the demo', async () => {
    const dentist = await visitor('dentist')
    const admin = await visitor('practice_admin')
    expect(admin.patientId).not.toBe(dentist.patientId)
    expect((await admin.client.from('patients').select('id').eq('id', dentist.patientId)).data).toEqual([])
    expect((await admin.client.from('profiles').select('id')).data).toEqual([{ id: admin.id }])
    expect((await admin.api('/api/demo/session', { role: 'dentist' })).status).toBe(403)
    expect((await admin.api('/api/auth/me', undefined, 'GET', inject('apiBaseUrl'))).status).toBe(403)
    const staffCookie = await sessionCookieFor('practice_admin')
    const staffAccess = await fetch(inject('apiBaseUrl') + `/api/patients/${dentist.patientId}`, { headers: { cookie: staffCookie } })
    expect(staffAccess.status).toBe(404)
    const claim = { category: 'clinical', patientId: dentist.patientId, idempotencyKey: randomUUID() }
    expect((await admin.api('/api/demo/generate', claim)).status).toBe(404)
    expect((await dentist.api('/api/knowledge/query', { question: 'What is dry mouth?' })).status).toBe(400)
    const fixed = await dentist.api('/api/knowledge/query', { topic: 'dry-mouth' })
    expect(await fixed.json()).toMatchObject({ data: { status: 'answered', claims: [{ citations: [{ url: 'https://www.nidcr.nih.gov/health-info/dry-mouth' }] }] } })
    expect((await admin.api('/api/knowledge/sources')).status).toBe(403)
    const simulated = await admin.api('/api/education/drafts', { topic: 'dry-mouth' })
    expect(await simulated.json()).toMatchObject({ data: { simulation: true } })
    expect((await dentist.api('/api/education/drafts')).status).toBe(403)
    expect((await admin.api('/api/education/' + randomUUID() + '/publish', { expectedVersion: 1 })).status).toBe(403)

    const generated = await dentist.api('/api/demo/generate', claim)
    expect(generated.status, JSON.stringify(await generated.clone().json())).toBe(200)
    const path = `/api/clinical-notes/${(await generated.json()).data.id}`
    const note: ClinicalNote = (await (await dentist.api(path)).json()).data
    const fields = { ...clinicalReviewValues(note.generatedNote!), plan: [] }
    const correction = { expectedVersion: note.version, intent: 'save', payload: fields, correctionReason: 'Compared the synthetic fixture with the draft.' }
    expect((await admin.api(path)).status).toBe(404)
    expect((await admin.api(`/api/demo/source/${note.documentId}`)).status).toBe(404)
    expect((await dentist.api(`/api/demo/source/${note.documentId}`)).status).toBe(200)
    expect((await dentist.api(path, { ...correction, payload: { ...fields, assessment: 'Arbitrary entry' } }, 'PATCH')).status).toBe(422)
    expect((await dentist.api(path, correction, 'PATCH')).status).toBe(200)
    const acknowledgments = [...new Set(note.warnings.map(w => w.code))]
    expect((await dentist.api(path + '/review', { expectedVersion: note.version + 1, decision: 'approve', acknowledgedWarnings: acknowledgments })).status).toBe(200)

    const extracted = await admin.api('/api/demo/generate', { category: 'insurance', patientId: admin.patientId, idempotencyKey: randomUUID() })
    expect(extracted.status, JSON.stringify(await extracted.clone().json())).toBe(200)
    const insurancePath = `/api/insurance/${(await extracted.json()).data.id}`
    const record: InsuranceRecord = (await (await admin.api(insurancePath)).json()).data
    const corrected = { ...insuranceReviewValues(record.draft!), exclusions: [] }
    expect((await admin.api(insurancePath, { ...correction, expectedVersion: record.version, payload: corrected }, 'PATCH')).status).toBe(200)
    expect((await admin.api(insurancePath + '/review', {
      expectedVersion: record.version + 1, decision: 'approve', acknowledgedWarnings: [...new Set(record.warnings.map(w => w.code))],
    })).status).toBe(200)
    const audit = (await (await admin.api('/api/audit')).json()).data.items
    expect(audit.map((item: { resourceId: string }) => item.resourceId)).not.toContain(note.workflowId)
    expect(audit.map((item: { resourceId: string }) => item.resourceId)).toContain(record.workflowId)

    assertLoopbackUrl(local.databaseUrl!)
    const operator = new Pool({ connectionString: local.databaseUrl })
    try {
      await operator.query('update private.demo_sessions set expires_at = now() - interval \'2 hours\' where actor_id = $1', [dentist.id])
      expect((await dentist.api(path)).status).toBe(403)
      expect((await dentist.api('/api/knowledge/query', { topic: 'dry-mouth' })).status).toBe(403)
      expect((await dentist.client.from('clinical_notes').select('id')).data).toEqual([])
      expect((await dentist.api(`/api/demo/source/${note.documentId}`)).status).toBe(403)
      expect((await operator.query('select private.purge_expired_demos($1) as removed', [dentist.id])).rows[0].removed).toBe(1)
      expect((await operator.query('select id from auth.users where id = $1', [dentist.id])).rowCount).toBe(0)
      expect((await admin.api(insurancePath)).status).toBe(200)
      await operator.query('update private.demo_sessions set expires_at = now() - interval \'2 hours\' where actor_id = $1', [admin.id])
      expect((await operator.query('select private.purge_expired_demos($1) as removed', [admin.id])).rows[0].removed).toBe(1)
    }
    finally {
      await operator.end()
    }
  })
})
