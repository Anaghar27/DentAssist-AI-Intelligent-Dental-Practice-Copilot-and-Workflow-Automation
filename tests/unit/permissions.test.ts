import { describe, expect, it } from 'vitest'
import { canReadCategory, hasCapability, navigationFor } from '../../shared/permissions'
import { STAFF_ROLES, isStaffRole } from '../../shared/types/roles'

// Mirrors the role matrix in the M1 spec (section 4). NOTE: these are unit tests of the UI/server
// helper only. Real enforcement is verified by tests/integration/rls.test.ts with real JWTs.
describe('role capability matrix', () => {
  const expected = {
    'patients:read': { dentist: true, assistant: true, admin_staff: true, practice_admin: true },
    'clinical:read': { dentist: true, assistant: true, admin_staff: false, practice_admin: true },
    'insurance:read': { dentist: false, assistant: false, admin_staff: true, practice_admin: true },
    'clinical:approve': { dentist: true, assistant: false, admin_staff: false, practice_admin: false },
    'insurance:approve': { dentist: false, assistant: false, admin_staff: true, practice_admin: true },
    'audit:read': { dentist: false, assistant: false, admin_staff: false, practice_admin: true },
    'profile:read_own': { dentist: true, assistant: true, admin_staff: true, practice_admin: true },
  } as const

  for (const [capability, byRole] of Object.entries(expected)) {
    for (const role of STAFF_ROLES) {
      it(`${role} ${byRole[role] ? 'has' : 'lacks'} ${capability}`, () => {
        expect(hasCapability(role, capability as keyof typeof expected)).toBe(byRole[role])
      })
    }
  }

  it('canReadCategory matches the matrix', () => {
    expect(canReadCategory('assistant', 'insurance')).toBe(false)
    expect(canReadCategory('admin_staff', 'clinical')).toBe(false)
    expect(canReadCategory('practice_admin', 'clinical')).toBe(true)
  })
})

describe('navigationFor', () => {
  const labels = (role: (typeof STAFF_ROLES)[number]) => navigationFor(role).map(item => item.label)

  it('is role-aware', () => {
    expect(labels('dentist')).toEqual(['Dashboard', 'Patients', 'Clinical documentation', 'Reviews', 'Workflows', 'Dental knowledge', 'Education drafts'])
    expect(labels('assistant')).toEqual(['Dashboard', 'Patients', 'Clinical documentation', 'Reviews', 'Workflows', 'Dental knowledge', 'Education drafts'])
    expect(labels('admin_staff')).toEqual(['Dashboard', 'Patients', 'Insurance processing', 'Reviews', 'Workflows', 'Dental knowledge', 'Education drafts'])
    expect(labels('practice_admin')).toEqual(['Dashboard', 'Patients', 'Clinical documentation', 'Insurance processing', 'Reviews', 'Workflows', 'Dental knowledge', 'Education drafts', 'Audit log'])
  })

  it('exposes no links to unimplemented features', () => {
    for (const role of STAFF_ROLES) {
      for (const item of navigationFor(role)) {
        if (item.to) expect(['/dashboard', '/patients', '/clinical-notes', '/insurance', '/reviews', '/workflows', '/audit', '/knowledge', '/editorial']).toContain(item.to)
      }
    }
  })
})

describe('isStaffRole', () => {
  it('only accepts known roles', () => {
    expect(isStaffRole('dentist')).toBe(true)
    expect(isStaffRole('superuser')).toBe(false)
    expect(isStaffRole(undefined)).toBe(false)
  })
})
