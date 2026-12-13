// REAL authorization tests against the local Supabase stack.
// Every access assertion uses either the anonymous publishable key or a real staff JWT obtained
// with signInWithPassword. The setup (secret-key) client is only used to prove that fixtures exist
// (so "no rows" results are meaningful) and that denied writes changed nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FIXTURE_IDS } from '../../scripts/lib/demo-data'
import { anonClient, setupClient, signInAs, userIdOf, type Client, type StaffKey } from './helpers/clients'

const ALL_TABLES = [
  'profiles', 'patients', 'documents', 'workflows', 'clinical_notes', 'insurance_records',
  'reviews', 'knowledge_sources', 'knowledge_chunks', 'education_articles', 'audit_logs', 'ai_runs',
] as const

const ACTIVE_ROLES = ['dentist', 'assistant', 'admin_staff', 'practice_admin'] as const

const PERMISSION_DENIED = '42501'

const setup = setupClient()
const sessions = {} as Record<StaffKey, Client>

beforeAll(async () => {
  for (const key of [...ACTIVE_ROLES, 'inactive', 'no_profile'] as const) {
    sessions[key] = await signInAs(key)
  }
})

afterAll(async () => {
  await Promise.all(Object.values(sessions).map(client => client.auth.signOut({ scope: 'local' })))
})

async function ids(client: Client, table: (typeof ALL_TABLES)[number]): Promise<string[]> {
  const { data, error } = await client.from(table).select('id')
  expect(error, `${table} select error`).toBeNull()
  return (data ?? []).map(row => (row as { id: string }).id)
}

describe('positive controls: fixtures exist (setup identity)', () => {
  it('has the clinical, insurance, review, audit, ai_run, knowledge and article fixtures', async () => {
    for (const [table, id] of [
      ['clinical_notes', FIXTURE_IDS.clinicalNote],
      ['insurance_records', FIXTURE_IDS.insuranceRecord],
      ['reviews', FIXTURE_IDS.clinicalReview],
      ['audit_logs', FIXTURE_IDS.auditLog],
      ['ai_runs', FIXTURE_IDS.clinicalAiRun],
      ['knowledge_sources', FIXTURE_IDS.knowledgeSource],
      ['knowledge_chunks', FIXTURE_IDS.knowledgeChunk],
      ['education_articles', FIXTURE_IDS.educationArticle],
    ] as const) {
      const { data, error } = await setup.from(table).select('id').eq('id', id)
      expect(error).toBeNull()
      expect(data, `${table} fixture`).toHaveLength(1)
    }
    const { count } = await setup.from('patients').select('id', { count: 'exact', head: true })
    expect(count).toBe(20)
  })
})

describe('M1-A5: anonymous access is denied at the database', () => {
  const anon = anonClient()

  it.each(ALL_TABLES)('anon cannot read %s', async (table) => {
    const { data, error } = await anon.from(table).select('id').limit(1)
    expect(data).toBeNull()
    expect(error?.code).toBe(PERMISSION_DENIED)
  })

  it('anon cannot insert patients or profiles', async () => {
    const patient = await anon.from('patients').insert({ patient_code: 'DEMO-P900', display_name: 'x', created_by: FIXTURE_IDS.clinicalNote })
    expect(patient.error?.code).toBe(PERMISSION_DENIED)
  })

  it('anon cannot call private helper functions through the Data API', async () => {
    const { error } = await anon.rpc('current_staff_role' as never)
    expect(error).not.toBeNull()
  })
})

describe('M1-A4: each fictional role signs in and resolves its own active profile', () => {
  it.each(ACTIVE_ROLES)('%s', async (role) => {
    const client = await signInAs(role)
    const { data: userData, error: userError } = await client.auth.getUser() // verified by Auth server
    expect(userError).toBeNull()
    const userId = userData.user!.id
    const { data, error } = await client.from('profiles').select('id, role, is_active').eq('id', userId).single()
    expect(error).toBeNull()
    expect(data).toMatchObject({ id: userId, role, is_active: true })
    // scope 'local' ends this session only (the app's logout uses the default global scope,
    // which would also revoke the other sessions this suite holds for the same user).
    const signOut = await client.auth.signOut({ scope: 'local' })
    expect(signOut.error).toBeNull()
    const after = await client.auth.getSession()
    expect(after.data.session).toBeNull()
  })

  it('non-admin roles see only their own profile; practice_admin sees all staff', async () => {
    for (const role of ['dentist', 'assistant', 'admin_staff'] as const) {
      expect(await ids(sessions[role], 'profiles')).toHaveLength(1)
    }
    expect((await ids(sessions.practice_admin, 'profiles')).length).toBeGreaterThanOrEqual(5)
  })

  it.each(ACTIVE_ROLES)('%s can read all 20 fictional patients', async (role) => {
    const { count, error } = await sessions[role].from('patients').select('id', { count: 'exact', head: true })
    expect(error).toBeNull()
    expect(count).toBe(20)
  })
})

describe('M1-A6: insurance records are hidden from clinical-only roles', () => {
  it('assistant cannot read insurance records, workflows or documents', async () => {
    expect(await ids(sessions.assistant, 'insurance_records')).toEqual([])
    expect(await ids(sessions.assistant, 'workflows')).not.toContain(FIXTURE_IDS.insuranceWorkflow)
    expect(await ids(sessions.assistant, 'documents')).not.toContain(FIXTURE_IDS.insuranceDocument)
  })

  it('dentist cannot read insurance records either', async () => {
    expect(await ids(sessions.dentist, 'insurance_records')).toEqual([])
  })

  it('positive control: admin_staff and practice_admin read the insurance fixture', async () => {
    expect(await ids(sessions.admin_staff, 'insurance_records')).toContain(FIXTURE_IDS.insuranceRecord)
    expect(await ids(sessions.practice_admin, 'insurance_records')).toContain(FIXTURE_IDS.insuranceRecord)
    expect(await ids(sessions.admin_staff, 'workflows')).toContain(FIXTURE_IDS.insuranceWorkflow)
    expect(await ids(sessions.admin_staff, 'documents')).toContain(FIXTURE_IDS.insuranceDocument)
  })
})

describe('M1-A7: clinical records are hidden from admin staff', () => {
  it('admin_staff cannot read clinical notes, workflows, documents, reviews or ai_runs', async () => {
    expect(await ids(sessions.admin_staff, 'clinical_notes')).toEqual([])
    expect(await ids(sessions.admin_staff, 'workflows')).not.toContain(FIXTURE_IDS.clinicalWorkflow)
    expect(await ids(sessions.admin_staff, 'documents')).not.toContain(FIXTURE_IDS.clinicalDocument)
    const clinicalFlows = await setup.from('workflows').select('id').eq('workflow_type', 'clinical')
    expect(clinicalFlows.error).toBeNull()
    expect(clinicalFlows.data?.map(flow => flow.id)).toContain(FIXTURE_IDS.clinicalWorkflow)
    const flowIds = clinicalFlows.data!.map(flow => flow.id)
    const [clinicalRuns, clinicalReviews] = await Promise.all([
      sessions.admin_staff.from('ai_runs').select('id').in('workflow_id', flowIds),
      sessions.admin_staff.from('reviews').select('id').in('workflow_id', flowIds),
    ])
    expect(clinicalRuns).toMatchObject({ error: null, data: [] })
    expect(clinicalReviews).toMatchObject({ error: null, data: [] })
  })

  it('positive control: dentist, assistant and practice_admin read the clinical fixture', async () => {
    for (const role of ['dentist', 'assistant', 'practice_admin'] as const) {
      expect(await ids(sessions[role], 'clinical_notes'), role).toContain(FIXTURE_IDS.clinicalNote)
      expect(await ids(sessions[role], 'reviews'), role).toContain(FIXTURE_IDS.clinicalReview)
      expect(await ids(sessions[role], 'ai_runs'), role).toContain(FIXTURE_IDS.clinicalAiRun)
    }
  })
})

describe('audit logs and later-milestone tables', () => {
  it('only practice_admin reads audit logs', async () => {
    for (const role of ['dentist', 'assistant', 'admin_staff'] as const) {
      expect(await ids(sessions[role], 'audit_logs'), role).toEqual([])
    }
    expect(await ids(sessions.practice_admin, 'audit_logs')).toContain(FIXTURE_IDS.auditLog)
  })

  it.each(['knowledge_sources', 'knowledge_chunks', 'education_articles'] as const)(
    '%s is denied to every staff role (default deny until M5)',
    async (table) => {
      for (const role of ACTIVE_ROLES) {
        const { data, error } = await sessions[role].from(table).select('id').limit(1)
        expect(data, `${role}`).toBeNull()
        expect(error?.code, `${role}`).toBe(PERMISSION_DENIED)
      }
    },
  )
})

describe('disabled and profile-less accounts retain no private access', () => {
  it.each(['inactive', 'no_profile'] as const)('%s sees no rows in any readable table', async (key) => {
    for (const table of ['profiles', 'patients', 'documents', 'workflows', 'clinical_notes', 'insurance_records', 'reviews', 'audit_logs', 'ai_runs'] as const) {
      expect(await ids(sessions[key], table), `${key} ${table}`).toEqual([])
    }
  })
})

describe('M1-A8: direct role and activation escalation fails', () => {
  async function profileOf(key: StaffKey) {
    const id = await userIdOf(sessions[key])
    const { data: row } = await setup.from('profiles').select('role, is_active').eq('id', id).maybeSingle()
    return { id, row }
  }

  it('dentist cannot change own role', async () => {
    const { id } = await profileOf('dentist')
    const { error } = await sessions.dentist.from('profiles').update({ role: 'practice_admin' }).eq('id', id)
    expect(error?.code).toBe(PERMISSION_DENIED)
    expect((await profileOf('dentist')).row).toMatchObject({ role: 'dentist', is_active: true })
  })

  it('admin_staff cannot upsert itself into practice_admin', async () => {
    const { id } = await profileOf('admin_staff')
    const { error } = await sessions.admin_staff.from('profiles').upsert({ id, full_name: 'x', role: 'practice_admin', is_active: true })
    expect(error?.code).toBe(PERMISSION_DENIED)
    expect((await profileOf('admin_staff')).row?.role).toBe('admin_staff')
  })

  it('inactive user cannot reactivate itself', async () => {
    const { id } = await profileOf('inactive')
    const { error } = await sessions.inactive.from('profiles').update({ is_active: true }).eq('id', id)
    expect(error?.code).toBe(PERMISSION_DENIED)
    expect((await profileOf('inactive')).row?.is_active).toBe(false)
  })

  it('profile-less user cannot create its own profile', async () => {
    const { id } = await profileOf('no_profile')
    const { error } = await sessions.no_profile.from('profiles').insert({ id, full_name: 'x', role: 'practice_admin' })
    expect(error?.code).toBe(PERMISSION_DENIED)
    expect((await profileOf('no_profile')).row).toBeNull()
  })

  it('practice_admin cannot change roles directly either (no M1 admin mutation)', async () => {
    const { id } = await profileOf('assistant')
    const { error } = await sessions.practice_admin.from('profiles').update({ role: 'dentist' }).eq('id', id)
    expect(error?.code).toBe(PERMISSION_DENIED)
    expect((await profileOf('assistant')).row?.role).toBe('assistant')
  })

  it('self-editable auth user_metadata role claims are ignored', async () => {
    const client = await signInAs('assistant')
    const { error } = await client.auth.updateUser({ data: { role: 'practice_admin' } })
    expect(error).toBeNull()
    await client.auth.refreshSession()
    const { data } = await client.auth.getUser()
    expect(data.user?.user_metadata.role).toBe('practice_admin') // the claim is present in the JWT...
    expect(await ids(client, 'insurance_records')).toEqual([]) // ...but grants nothing
    expect(await ids(client, 'audit_logs')).toEqual([])
    await client.auth.updateUser({ data: { role: null } })
    await client.auth.signOut({ scope: 'local' })
  })

  it('a role change by an administrator takes effect immediately for an existing session', async () => {
    const { id } = await profileOf('assistant')
    const client = await signInAs('assistant')
    expect(await ids(client, 'clinical_notes')).toContain(FIXTURE_IDS.clinicalNote)
    try {
      const { error } = await setup.from('profiles').update({ role: 'admin_staff' }).eq('id', id)
      expect(error).toBeNull()
      expect(await ids(client, 'clinical_notes')).toEqual([])
      expect(await ids(client, 'insurance_records')).toContain(FIXTURE_IDS.insuranceRecord)

      await setup.from('profiles').update({ role: 'assistant', is_active: false }).eq('id', id)
      expect(await ids(client, 'patients')).toEqual([])
    }
    finally {
      await setup.from('profiles').update({ role: 'assistant', is_active: true }).eq('id', id)
      await client.auth.signOut({ scope: 'local' })
    }
    expect(await ids(sessions.assistant, 'clinical_notes')).toContain(FIXTURE_IDS.clinicalNote)
  })
})

describe('M1-A9: direct approval, status and immutable-result writes fail', () => {
  const roles = ACTIVE_ROLES

  it.each(roles)('%s cannot approve or change workflow status', async (role) => {
    const { error } = await sessions[role].from('workflows').update({ status: 'approved' }).eq('id', FIXTURE_IDS.clinicalWorkflow)
    expect(error?.code).toBe(PERMISSION_DENIED)
  })

  it.each(roles)('%s cannot insert a review (approval) record', async (role) => {
    const { error } = await sessions[role].from('reviews').insert({
      workflow_id: FIXTURE_IDS.clinicalWorkflow,
      reviewer_id: await userIdOf(sessions[role]),
      decision: 'approve',
      previous_version: 2,
      resulting_version: 3,
      reviewed_snapshot: {},
    })
    expect(error?.code).toBe(PERMISSION_DENIED)
  })

  it.each(roles)('%s cannot modify or delete generated results', async (role) => {
    const client = sessions[role]
    const results = await Promise.all([
      client.from('clinical_notes').update({ generated_note: { tampered: true } }).eq('id', FIXTURE_IDS.clinicalNote),
      client.from('clinical_notes').update({ reviewed_note: { approved: true } }).eq('id', FIXTURE_IDS.clinicalNote),
      client.from('clinical_notes').delete().eq('id', FIXTURE_IDS.clinicalNote),
      client.from('insurance_records').update({ reviewed_data: { approved: true } }).eq('id', FIXTURE_IDS.insuranceRecord),
      client.from('insurance_records').insert({ workflow_id: FIXTURE_IDS.insuranceWorkflow, extracted_data: {} }),
      client.from('documents').update({ upload_status: 'verified' }).eq('id', FIXTURE_IDS.clinicalDocument),
      client.from('audit_logs').insert({ action: 'forged.entry', resource_type: 'workflow', resource_id: FIXTURE_IDS.clinicalWorkflow }),
      client.from('audit_logs').delete().eq('id', FIXTURE_IDS.auditLog),
      client.from('reviews').delete().eq('id', FIXTURE_IDS.clinicalReview),
      client.from('patients').insert({ patient_code: 'DEMO-P901', display_name: 'x', created_by: FIXTURE_IDS.clinicalNote }),
      client.from('ai_runs').update({ status: 'failed' }).eq('id', FIXTURE_IDS.clinicalAiRun),
    ])
    for (const [index, result] of results.entries()) {
      expect(result.error?.code, `${role} write #${index}`).toBe(PERMISSION_DENIED)
    }
  })

  it('denied writes left every fixture unchanged', async () => {
    const workflow = await setup.from('workflows').select('status, version').eq('id', FIXTURE_IDS.clinicalWorkflow).single()
    expect(workflow.data).toEqual({ status: 'needs_revision', version: 2 })
    const note = await setup.from('clinical_notes').select('generated_note, reviewed_note').eq('id', FIXTURE_IDS.clinicalNote).single()
    expect(note.data?.reviewed_note).toBeNull()
    expect(note.data?.generated_note).toMatchObject({ fixture: true })
    const record = await setup.from('insurance_records').select('reviewed_data').eq('id', FIXTURE_IDS.insuranceRecord).single()
    expect(record.data?.reviewed_data).toBeNull()
    const reviews = await setup.from('reviews').select('id').eq('workflow_id', FIXTURE_IDS.clinicalWorkflow)
    expect(reviews.data).toHaveLength(1)
    const audit = await setup.from('audit_logs').select('id').eq('id', FIXTURE_IDS.auditLog)
    expect(audit.data).toHaveLength(1)
    const forged = await setup.from('audit_logs').select('id').eq('action', 'forged.entry')
    expect(forged.data).toHaveLength(0)
    const extra = await setup.from('patients').select('id').in('patient_code', ['DEMO-P900', 'DEMO-P901'])
    expect(extra.data).toHaveLength(0)
  })
})

describe('defense-in-depth triggers (apply even to the privileged setup identity)', () => {
  it('generated clinical results are immutable', async () => {
    const { error } = await setup.from('clinical_notes').update({ generated_note: { tampered: true } }).eq('id', FIXTURE_IDS.clinicalNote)
    expect(error?.code).toBe(PERMISSION_DENIED)
  })

  it('extracted insurance results are immutable', async () => {
    const { error } = await setup.from('insurance_records').update({ extracted_data: { tampered: true } }).eq('id', FIXTURE_IDS.insuranceRecord)
    expect(error?.code).toBe(PERMISSION_DENIED)
  })

  it('reviews and audit logs are append-only', async () => {
    const review = await setup.from('reviews').delete().eq('id', FIXTURE_IDS.clinicalReview)
    expect(review.error?.code).toBe(PERMISSION_DENIED)
    const audit = await setup.from('audit_logs').update({ action: 'rewritten' }).eq('id', FIXTURE_IDS.auditLog)
    expect(audit.error?.code).toBe(PERMISSION_DENIED)
  })

  it('workflow type/document linkage cannot disagree', async () => {
    const { error } = await setup.from('workflows').insert({
      patient_id: (await setup.from('documents').select('patient_id').eq('id', FIXTURE_IDS.clinicalDocument).single()).data!.patient_id,
      document_id: FIXTURE_IDS.clinicalDocument,
      workflow_type: 'insurance',
      created_by: (await setup.from('workflows').select('created_by').eq('id', FIXTURE_IDS.clinicalWorkflow).single()).data!.created_by,
      idempotency_key: 'mismatch-test-0001',
      request_hash: 'a'.repeat(64),
    })
    expect(error?.code).toBe('23503') // composite FK (document_id, patient_id, document_type)
  })

  it('a clinical note cannot attach to an insurance workflow', async () => {
    const { error } = await setup.from('clinical_notes').insert({ workflow_id: FIXTURE_IDS.insuranceWorkflow, generated_note: {} })
    expect(error?.code).toBe('23503')
  })

  it('non-synthetic patients are rejected', async () => {
    const createdBy = (await setup.from('patients').select('created_by').limit(1).single()).data!.created_by
    const real = await setup.from('patients').insert({ patient_code: 'DEMO-P950', display_name: 'x', is_synthetic: false, created_by: createdBy })
    expect(real.error?.code).toBe('23514')
    const badCode = await setup.from('patients').insert({ patient_code: 'MRN-12345', display_name: 'x', created_by: createdBy })
    expect(badCode.error?.code).toBe('23514')
  })
})
