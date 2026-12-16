import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServerClient } from '@supabase/ssr'
import { Pool } from 'pg'
import { describe, expect, inject, it } from 'vitest'
import { assertLoopbackUrl, getLocalSupabase } from '../../scripts/lib/local-supabase'
import type { ClinicalNote } from '../../shared/types/clinical'
import type { InsuranceRecord } from '../../shared/types/insurance'
import type { Database } from '../../shared/types/database'
import { clinicalReviewValues } from '../../shared/schemas/review'
import { insuranceReviewValues } from '../../shared/schemas/insurance'
import { educationTopics, knowledgeTopics } from '../../shared/knowledge/catalog'
import { sessionCookieFor } from './helpers/clients'

describe.runIf(process.env.DENTASSIST_TEST_DEMO === '1')('isolated public demo with real local Auth', () => {
  const local = getLocalSupabase()

  async function visitor(role: 'dentist' | 'practice_admin', provision = true) {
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
    if (!provision) return { client, id, api, patientId: '' }
    expect((await api('/api/demo/session', { role })).status).toBe(200)
    const patients = await client.from('patients').select('id,patient_code,display_name,age_group')
    expect(patients.error).toBeNull()
    expect(patients.data).toHaveLength(1)
    const patientId = patients.data![0]!.id
    expect(patients.data![0]!.patient_code).toMatch(/^DEMO-P\d{3}$/)
    expect(patients.data![0]).toMatchObject({ display_name: 'Maya Bennett', age_group: 'adult' })
    return { client, id, api, patientId }
  }

  it('uses one Maya patient for both sources and preserves old versions, failures and provider boundaries', async () => {
    const staff = await visitor('practice_admin')
    const outside = await visitor('dentist', false)
    const make = (category: 'clinical' | 'insurance', idempotencyKey = randomUUID()) => ({
      category, patientId: staff.patientId, idempotencyKey,
    })
    expect((await outside.api('/api/demo/generate', make('clinical'))).status).toBe(403)
    expect((await staff.api('/api/demo/generate', make('clinical'), 'POST', inject('demoMisconfiguredUrl'))).status).toBe(403)
    expect((await staff.api('/api/demo/generate', { ...make('clinical'), filename: 'arbitrary.txt' })).status).toBe(422)
    const operator = new Pool({ connectionString: local.databaseUrl })
    try {
      // Simulate an active workspace provisioned before the forward-only migration.
      await operator.query('update public.patients set display_name=\'Synthetic demo patient\', age_group=null where id=$1', [staff.patientId])
      const legacy = await staff.api('/api/demo/generate', make('insurance'))
      expect(legacy.status).toBe(200)
      const old = await staff.api(`/api/insurance/${(await legacy.json()).data.id}`)
      const oldRecord: InsuranceRecord = (await old.json()).data
      expect(oldRecord.source.filename).toBe('cedar.pdf')
      const oldDownload = `/api/demo/source/${oldRecord.documentId}`
      expect((await staff.api(oldDownload)).status).toBe(200)

      await operator.query('update public.patients set display_name=\'Maya Bennett\', age_group=\'adult\' where id=$1', [staff.patientId])
      const newInsurance = await staff.api('/api/demo/generate', make('insurance'))
      expect(newInsurance.status).toBe(200)
      const insurancePath = `/api/insurance/${(await newInsurance.json()).data.id}`
      const record: InsuranceRecord = (await (await staff.api(insurancePath)).json()).data
      expect(record).toMatchObject({ patientId: staff.patientId, source: { filename: 'cedar-harbor-benefits.pdf' },
        draft: { memberName: 'Maya Bennett', inNetwork: { annualMaximumCents: 150000, familyDeductibleCents: null },
          outOfNetwork: { annualMaximumCents: 100000 } }, requiresReview: true })
      expect((await staff.api(oldDownload)).status).toBe(200)
      expect((await staff.api(`/api/demo/source/${record.documentId}`)).status).toBe(200)
      const corrected = insuranceReviewValues(record.draft!)
      expect((await staff.api(insurancePath, { expectedVersion: record.version, intent: 'save',
        payload: { ...corrected, inNetwork: { ...corrected.inNetwork, preventivePct: 99 } },
        correctionReason: 'Deliberately incorrect synthetic evidence check.',
      }, 'PATCH')).status).toBe(422)

      const failed = make('clinical')
      expect((await staff.api('/api/demo/generate', failed, 'POST', inject('demoFailureUrl'))).status).toBeGreaterThanOrEqual(500)
      const failedRows = await operator.query('select status from public.workflows where created_by=$1 and idempotency_key=$2', [staff.id, failed.idempotencyKey])
      expect(failedRows.rows).toEqual([{ status: 'failed' }])
      const claim = make('clinical')
      const concurrent = await Promise.all(Array.from({ length: 2 }, () => staff.api('/api/demo/generate', claim)))
      expect(concurrent.every(r => r.status === 200 || r.status === 409)).toBe(true)
      const success = concurrent.find(r => r.ok)!
      expect(success).toBeDefined()
      const clinical: ClinicalNote = (await (await staff.api(`/api/clinical-notes/${(await success.json()).data.id}`)).json()).data
      expect(clinical).toMatchObject({ patientId: staff.patientId, source: { filename: 'bennett-consultation.txt' },
        generatedNote: { assessment: null, objective: ['Tooth 14 has an existing occlusal composite restoration.', 'Tooth 14 was not tender to percussion.'] } })
      expect((await operator.query('select id from public.documents where uploaded_by=$1 and original_filename=\'bennett-consultation.txt\'', [staff.id])).rowCount).toBe(1)
      expect((await operator.query('select id from public.workflows where created_by=$1 and idempotency_key=$2', [staff.id, claim.idempotencyKey])).rowCount).toBe(1)
    }
    finally {
      await operator.query('update private.demo_sessions set expires_at=now()-interval \'2 hours\' where actor_id=$1', [staff.id])
      await operator.query('select private.purge_expired_demos($1)', [staff.id])
      await operator.end()
    }
  })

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
  it('lists every seeded article and filters each one with its public citations', async () => {
    assertLoopbackUrl(local.databaseUrl!)
    const operator = new Pool({ connectionString: local.databaseUrl })
    try {
      await operator.query(readFileSync('docs/deployment/sql/demo-library.sql', 'utf8'))
      const url = inject('demoApiUrl') + '/api/education'
      const list = await (await fetch(url)).json()
      expect(list.data).toHaveLength(educationTopics.length)
      for (const topic of educationTopics) {
        const summary = { slug: topic, category: topic, title: knowledgeTopics[topic].title }
        expect(list.data).toContainEqual(expect.objectContaining(summary))
        expect(await (await fetch(url + '?category=' + topic)).json()).toMatchObject({ data: [summary] })
        const { data } = await (await fetch(url + '/' + topic)).json()
        expect(data.content.title).toBe(summary.title)
        expect(data.citations).toHaveLength(2)
        for (const citation of data.citations) {
          expect(citation.url).toBe('https://www.nidcr.nih.gov/health-info/' + topic)
          expect(data.content.sections[0].paragraphs).toContain(citation.quote)
        }
      }
    }
    finally {
      await operator.end()
    }
  })

  it('admits only fixed public requests, reconciles usage, and falls back after provider failure', async () => {
    assertLoopbackUrl(local.databaseUrl!)
    const operator = new Pool({ connectionString: local.databaseUrl })
    const actors: string[] = []
    try {
      const dentist = await visitor('dentist')
      actors.push(dentist.id)
      const admin = await visitor('practice_admin')
      actors.push(admin.id)
      const base = inject('demoLiveUrl')
      await operator.query(readFileSync('docs/deployment/sql/demo-library.sql', 'utf8'))
      const library = await fetch(base + '/api/education/dry-mouth')
      expect(await library.json()).toMatchObject({ data: { slug: 'dry-mouth',
        citations: expect.arrayContaining([expect.objectContaining({ quote: 'Saliva helps with swallowing and protects teeth against decay.' })]) } })
      const vector = JSON.stringify([1, ...Array.from({ length: 1535 }, () => 0)])
      await operator.query(`insert into private.public_ai_query_vectors(topic,embedding)
        select t, $1::extensions.vector from unnest(array['oral-hygiene','fluoride','unsupported']) t`, [vector])
      await operator.query(`insert into private.public_ai_corpus_vectors(chunk_id,embedding)
        select c.id,$1::extensions.vector from public.knowledge_chunks c
        join public.knowledge_sources s on s.id=c.source_id
        where s.logical_key in ('oral-hygiene','fixture-handoff') and s.embedding_space='mock-token-hash-v1'`, [vector])
      await operator.query('update private.public_ai_control set enabled=true,daily_attempt_limit=40,daily_limit=4804000,monthly_limit=50000000')
      expect(await (await fetch(base + '/')).text()).not.toContain('private-test-key-sentinel')
      const match = await operator.query(`select source_key,audience from private.match_public_ai($1,'oral-hygiene')`, [dentist.id])
      expect(match.rows).toEqual([{ source_key: 'oral-hygiene', audience: 'public' }])
      expect((await dentist.api('/api/knowledge/query', { topic: 'oral-hygiene', question: 'unapproved' }, 'POST', base)).status).toBe(400)
      expect((await dentist.api('/api/demo/generate', { category: 'insurance', patientId: dentist.patientId, idempotencyKey: randomUUID() }, 'POST', base)).status).toBe(403)
      const admissions = await Promise.all([dentist.id, admin.id].map(id =>
        operator.query(`select private.admit_public_ai($1,'knowledge',null,'dry-mouth') as result`, [id])))
      expect(admissions.filter(item => item.rows[0].result.id)).toHaveLength(1)
      const denied = await admin.api('/api/knowledge/query', { topic: 'oral-hygiene' }, 'POST', base)
      expect(await denied.json()).toMatchObject({ data: { provider: 'mock' } })
      await operator.query('update private.public_ai_control set daily_limit=50000000')
      // Treat the probe reservation as resolved, independent of which visitor won admission.
      await operator.query('update private.public_ai_reservations set completed=true where slot=\'dry-mouth\'')
      const request = { category: 'clinical', patientId: dentist.patientId, idempotencyKey: randomUUID() }
      const result = await dentist.api('/api/demo/generate', request, 'POST', base)
      expect(result.status, JSON.stringify(await result.clone().json())).toBe(200)
      const { id } = (await result.json()).data
      const note = await dentist.api('/api/clinical-notes/' + id)
      expect(await note.json()).toMatchObject({ data: { provider: 'openai', requiresReview: true } })
      const replay = await dentist.api('/api/demo/generate', request, 'POST', base)
      expect(await replay.json()).toMatchObject({ data: { id } })
      const extracted = await admin.api('/api/demo/generate', {
        category: 'insurance', patientId: admin.patientId, idempotencyKey: randomUUID(),
      }, 'POST', base)
      expect(extracted.status).toBe(200)
      const insurance = await admin.api('/api/insurance/' + (await extracted.json()).data.id)
      expect(await insurance.json()).toMatchObject({ data: { provider: 'openai', requiresReview: true } })
      const question = { topic: 'oral-hygiene' }
      const draft = await dentist.api('/api/education/drafts', question, 'POST', base)
      expect(await draft.json()).toMatchObject({ data: { simulation: false, provider: 'openai' } })
      const answer = await admin.api('/api/knowledge/query', question, 'POST', base)
      expect(await answer.json()).toMatchObject({ data: { provider: 'openai',
        claims: [{ citations: [{ title: 'Oral Hygiene', quote: expect.stringContaining('fluoride toothpaste') }] }] } })
      const failed = await admin.api('/api/knowledge/query', { topic: 'fluoride' }, 'POST', base)
      expect(await failed.json()).toMatchObject({ data: { provider: 'mock' } })
      const ledger = await operator.query('select slot,charge,completed from private.public_ai_reservations order by admitted_at')
      expect(ledger.rows).toEqual([
        { slot: 'dry-mouth', charge: '4804000', completed: true },
        { slot: 'fixture', charge: '106250', completed: true },
        { slot: 'fixture', charge: '106250', completed: true },
        { slot: 'oral-hygiene', charge: '106250', completed: true },
        { slot: 'oral-hygiene', charge: '106250', completed: true },
        { slot: 'fluoride', charge: '4804000', completed: false },
      ])
      await operator.query('update private.demo_sessions set expires_at=statement_timestamp() - interval \'2 hours\' where actor_id=$1', [admin.id])
      expect((await admin.api('/api/knowledge/query', question, 'POST', base)).status).toBe(403)
      const purged = await operator.query('select private.purge_expired_demos($1) as n', [admin.id])
      expect(purged.rows[0]?.n).toBe(1)
      const scrubbed = await operator.query('select count(*)::integer as n from private.public_ai_reservations where actor_id=$1 or (operation=\'knowledge\' and result is not null)', [admin.id])
      expect(scrubbed.rows[0]?.n).toBe(0)
    }
    finally {
      try {
        await operator.query('update private.public_ai_control set enabled=false')
        await operator.query('update private.demo_sessions set expires_at=statement_timestamp() - interval \'2 hours\' where actor_id=any($1::uuid[])', [actors])
        for (const actor of actors) await operator.query('select private.purge_expired_demos($1)', [actor])
      }
      finally {
        await operator.end()
      }
    }
  })
})
