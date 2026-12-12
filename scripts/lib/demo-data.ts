// Deterministic, fictional demo data. No real people, patients or identifiers.
import { createHash } from 'node:crypto'
import type { StaffRole } from '../../shared/types/roles'

export interface DemoStaff {
  key: string
  email: string
  fullName: string
  role: StaffRole
  isActive: boolean
  /** When false, the auth user exists but has no staff profile (test fixture). */
  hasProfile: boolean
}

export const DEMO_EMAIL_DOMAIN = 'dentassist.test' // RFC 2606 reserved TLD

export const DEMO_STAFF: readonly DemoStaff[] = [
  { key: 'dentist', email: `dentist@${DEMO_EMAIL_DOMAIN}`, fullName: 'Avery Lane, DDS', role: 'dentist', isActive: true, hasProfile: true },
  { key: 'assistant', email: `assistant@${DEMO_EMAIL_DOMAIN}`, fullName: 'Jordan Pike', role: 'assistant', isActive: true, hasProfile: true },
  { key: 'admin_staff', email: `admin.staff@${DEMO_EMAIL_DOMAIN}`, fullName: 'Casey Morgan', role: 'admin_staff', isActive: true, hasProfile: true },
  { key: 'practice_admin', email: `practice.admin@${DEMO_EMAIL_DOMAIN}`, fullName: 'Riley Chen', role: 'practice_admin', isActive: true, hasProfile: true },
  // Test-only fixtures
  { key: 'inactive', email: `inactive.dentist@${DEMO_EMAIL_DOMAIN}`, fullName: 'Morgan Inactive (fixture)', role: 'dentist', isActive: false, hasProfile: true },
  { key: 'no_profile', email: `no.profile@${DEMO_EMAIL_DOMAIN}`, fullName: 'No Profile (fixture)', role: 'assistant', isActive: false, hasProfile: false },
]

const FIRST_NAMES = ['Ari', 'Bea', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kai', 'Lux', 'Max', 'Nia', 'Oz', 'Pip', 'Quin', 'Rae', 'Sol', 'Tam']
const AGE_GROUPS = ['adult', 'senior', 'teen', 'adult', 'child'] as const

export interface DemoPatient {
  patientCode: string
  displayName: string
  ageGroup: (typeof AGE_GROUPS)[number] | null
}

export const DEMO_PATIENTS: readonly DemoPatient[] = FIRST_NAMES.map((first, index) => {
  const n = index + 1
  return {
    patientCode: `DEMO-P${String(n).padStart(3, '0')}`,
    displayName: `${first} Demo-${String(n).padStart(3, '0')}`,
    ageGroup: n % 7 === 0 ? null : AGE_GROUPS[index % AGE_GROUPS.length]!,
  }
})

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** Fixed IDs so fixtures are repeatable and referenced by integration tests. */
export const FIXTURE_IDS = {
  clinicalDocument: '00000000-0000-4000-8000-0000000000d1',
  insuranceDocument: '00000000-0000-4000-8000-0000000000d2',
  clinicalWorkflow: '00000000-0000-4000-8000-0000000000a1',
  insuranceWorkflow: '00000000-0000-4000-8000-0000000000a2',
  clinicalNote: '00000000-0000-4000-8000-0000000000c1',
  insuranceRecord: '00000000-0000-4000-8000-0000000000e1',
  clinicalReview: '00000000-0000-4000-8000-0000000000b1',
  clinicalAiRun: '00000000-0000-4000-8000-0000000000f1',
  auditLog: '00000000-0000-4000-8000-0000000000a9',
  knowledgeSource: '00000000-0000-4000-8000-000000000051',
  knowledgeChunk: '00000000-0000-4000-8000-0000000000c9',
  educationArticle: '00000000-0000-4000-8000-0000000000e9',
} as const
