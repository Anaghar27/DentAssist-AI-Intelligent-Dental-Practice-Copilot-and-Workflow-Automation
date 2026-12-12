// DentAssist AI | repeatable LOCAL demo seed (Milestone 1)
//
//   npm run db:seed
//
// * Provisions one fictional account per staff role (+ two test-only fixture accounts) through
//   the Supabase Auth admin API, and their profiles. Roles are written to public.profiles only;
//   nothing is stored in user-editable auth metadata.
// * Upserts 20 fictional patients (DEMO-P001 ... DEMO-P020).
// * Inserts deterministic test fixtures (one clinical and one insurance record chain, etc.) used
//   as positive controls by the RLS integration tests.
// * Idempotent: safe to re-run; no duplicate users or patient codes.
// * Local only: refuses any non-loopback Supabase URL. Uses the local secret key obtained from
//   `supabase status` at runtime, never from source control.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../shared/types/database'
import { DEMO_PATIENTS, DEMO_STAFF, FIXTURE_IDS, sha256, type DemoStaff } from './lib/demo-data'
import { getDemoPassword, getLocalSupabase } from './lib/local-supabase'

type Admin = SupabaseClient<Database>

function fail(context: string, error: { message: string, code?: string } | null): never {
  throw new Error(`${context}: ${error?.code ?? ''} ${error?.message ?? 'unknown error'}`.trim())
}

async function findUserIdByEmail(admin: Admin, email: string): Promise<string | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) fail('listUsers', error)
    const match = data.users.find(user => user.email?.toLowerCase() === email.toLowerCase())
    if (match) return match.id
    if (data.users.length < 200) return null
  }
  return null
}

async function ensureStaff(admin: Admin, staff: DemoStaff, password: string): Promise<string> {
  let userId = await findUserIdByEmail(admin, staff.email)
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: staff.email,
      password,
      email_confirm: true,
    })
    if (error) fail(`createUser ${staff.email}`, error)
    userId = data.user.id
  }
  else {
    // Keep the local demo password in sync with DEMO_STAFF_PASSWORD; clear any metadata.
    const { error } = await admin.auth.admin.updateUserById(userId, { password, user_metadata: {} })
    if (error) fail(`updateUser ${staff.email}`, error)
  }

  if (staff.hasProfile) {
    const { error } = await admin
      .from('profiles')
      .upsert({ id: userId, full_name: staff.fullName, role: staff.role, is_active: staff.isActive }, { onConflict: 'id' })
    if (error) fail(`upsert profile ${staff.email}`, error)
  }
  else {
    const { error } = await admin.from('profiles').delete().eq('id', userId)
    if (error) fail(`remove fixture profile ${staff.email}`, error)
  }
  return userId
}

async function seedPatients(admin: Admin, createdBy: string): Promise<Map<string, string>> {
  const { data, error } = await admin
    .from('patients')
    .upsert(
      DEMO_PATIENTS.map(patient => ({
        patient_code: patient.patientCode,
        display_name: patient.displayName,
        age_group: patient.ageGroup,
        is_synthetic: true,
        created_by: createdBy,
      })),
      { onConflict: 'patient_code' },
    )
    .select('id, patient_code')
  if (error) fail('upsert patients', error)
  return new Map(data.map(row => [row.patient_code, row.id]))
}

async function insertIfMissing<T extends keyof Database['public']['Tables']>(
  admin: Admin,
  table: T,
  rows: Database['public']['Tables'][T]['Insert'][],
) {
  // ON CONFLICT (id) DO NOTHING: fixtures are never rewritten (some tables are append-only or
  // have immutable generated columns).
  const { error } = await admin.from(table).upsert(rows as never, { onConflict: 'id', ignoreDuplicates: true })
  if (error) fail(`insert fixtures into ${String(table)}`, error)
}

async function seedFixtures(admin: Admin, staff: Record<string, string>, patients: Map<string, string>) {
  const clinicalPatient = patients.get('DEMO-P001')!
  const insurancePatient = patients.get('DEMO-P002')!
  const dentist = staff.dentist!
  const assistant = staff.assistant!
  const adminStaff = staff.admin_staff!
  const practiceAdmin = staff.practice_admin!

  await insertIfMissing(admin, 'documents', [
    {
      id: FIXTURE_IDS.clinicalDocument,
      patient_id: clinicalPatient,
      uploaded_by: assistant,
      document_type: 'clinical_transcript',
      original_filename: 'fixture-clinical-transcript.txt',
      object_key: 'fixtures/DEMO-P001/clinical-transcript.txt',
      mime_type: 'text/plain',
      size_bytes: 512,
      checksum: sha256('fixture clinical transcript'),
      upload_status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
    },
    {
      id: FIXTURE_IDS.insuranceDocument,
      patient_id: insurancePatient,
      uploaded_by: adminStaff,
      document_type: 'insurance_pdf',
      original_filename: 'fixture-insurance-form.pdf',
      object_key: 'fixtures/DEMO-P002/insurance-form.pdf',
      mime_type: 'application/pdf',
      size_bytes: 2048,
      checksum: sha256('fixture insurance form'),
      upload_status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
    },
  ])

  await insertIfMissing(admin, 'workflows', [
    {
      id: FIXTURE_IDS.clinicalWorkflow,
      patient_id: clinicalPatient,
      document_id: FIXTURE_IDS.clinicalDocument,
      workflow_type: 'clinical',
      status: 'needs_revision',
      created_by: assistant,
      idempotency_key: 'fixture-clinical-0001',
      request_hash: sha256('fixture-clinical-request'),
      version: 2,
      attempt_count: 1,
    },
    {
      id: FIXTURE_IDS.insuranceWorkflow,
      patient_id: insurancePatient,
      document_id: FIXTURE_IDS.insuranceDocument,
      workflow_type: 'insurance',
      status: 'pending_review',
      created_by: adminStaff,
      idempotency_key: 'fixture-insurance-0001',
      request_hash: sha256('fixture-insurance-request'),
      version: 1,
      attempt_count: 1,
    },
  ])

  await insertIfMissing(admin, 'clinical_notes', [
    {
      id: FIXTURE_IDS.clinicalNote,
      workflow_id: FIXTURE_IDS.clinicalWorkflow,
      generated_note: { fixture: true, summary: 'Fictional fixture note for authorization tests.' },
      source_evidence: [],
      validation_warnings: [],
    },
  ])

  await insertIfMissing(admin, 'insurance_records', [
    {
      id: FIXTURE_IDS.insuranceRecord,
      workflow_id: FIXTURE_IDS.insuranceWorkflow,
      extracted_data: { fixture: true, payer: 'Fictional Mutual Dental (fixture)' },
      field_evidence: {},
      validation_warnings: [],
    },
  ])

  await insertIfMissing(admin, 'reviews', [
    {
      id: FIXTURE_IDS.clinicalReview,
      workflow_id: FIXTURE_IDS.clinicalWorkflow,
      reviewer_id: dentist,
      decision: 'request_revision',
      comment: 'Fixture review for authorization tests.',
      previous_version: 1,
      resulting_version: 2,
      reviewed_snapshot: { fixture: true },
    },
  ])

  await insertIfMissing(admin, 'ai_runs', [
    {
      id: FIXTURE_IDS.clinicalAiRun,
      workflow_id: FIXTURE_IDS.clinicalWorkflow,
      requested_by: assistant,
      task_type: 'fixture',
      provider: 'none',
      model_id: 'fixture',
      prompt_version: 'fixture-v0',
      status: 'succeeded',
      latency_ms: 0,
    },
  ])

  await insertIfMissing(admin, 'audit_logs', [
    {
      id: FIXTURE_IDS.auditLog,
      actor_id: practiceAdmin,
      action: 'fixture.seeded',
      resource_type: 'workflow',
      resource_id: FIXTURE_IDS.clinicalWorkflow,
      metadata: { fixture: true },
    },
  ])

  await insertIfMissing(admin, 'knowledge_sources', [
    {
      id: FIXTURE_IDS.knowledgeSource,
      source_key: 'fixture-source',
      title: 'Fixture knowledge source (fictional)',
      source_url: 'https://example.org/dentassist-fixture',
      publisher: 'Fixture Publisher',
      audience: 'staff_only',
      license_notes: 'Fictional fixture for authorization tests.',
      retrieved_at: '2026-01-01T00:00:00Z',
      content_hash: sha256('fixture source'),
      is_active: true,
    },
  ])

  await insertIfMissing(admin, 'knowledge_chunks', [
    {
      id: FIXTURE_IDS.knowledgeChunk,
      source_id: FIXTURE_IDS.knowledgeSource,
      chunk_index: 0,
      section_title: 'Fixture',
      content: 'Fictional fixture chunk content.',
      checksum: sha256('Fictional fixture chunk content.'),
    },
  ])

  await insertIfMissing(admin, 'education_articles', [
    {
      id: FIXTURE_IDS.educationArticle,
      slug: 'fixture-article',
      title: 'Fixture article (fictional)',
      category: 'fixture',
      generated_content: { fixture: true },
      source_references: [],
      status: 'draft',
      created_by: practiceAdmin,
    },
  ])
}

async function main() {
  const local = getLocalSupabase()
  const password = getDemoPassword()
  const admin = createClient<Database>(local.apiUrl, local.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })

  const staffIds: Record<string, string> = {}
  for (const staff of DEMO_STAFF) {
    staffIds[staff.key] = await ensureStaff(admin, staff, password)
  }
  const patients = await seedPatients(admin, staffIds.practice_admin!)
  await seedFixtures(admin, staffIds, patients)

  console.log(`Seeded ${DEMO_STAFF.length} fictional staff accounts (${DEMO_STAFF.filter(s => s.isActive).length} active):`)
  for (const staff of DEMO_STAFF) {
    console.log(`  ${staff.email.padEnd(36)} ${staff.hasProfile ? staff.role : '(no profile)'}${staff.hasProfile && !staff.isActive ? ' [inactive]' : ''}`)
  }
  console.log(`Seeded ${patients.size} fictional patients and authorization test fixtures.`)
  console.log('Password: the value of DEMO_STAFF_PASSWORD in your local .env (not printed).')
}

main().catch((error: unknown) => {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
