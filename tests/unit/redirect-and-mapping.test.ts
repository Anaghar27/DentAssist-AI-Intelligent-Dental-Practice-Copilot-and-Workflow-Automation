import { describe, expect, it } from 'vitest'
import { safeRedirectPath } from '../../shared/redirect'
import { mapProfileRow } from '../../server/utils/auth-mapping'
import { mapPatientRow, totalPages } from '../../server/utils/patients'

describe('safeRedirectPath', () => {
  it.each(['/dashboard', '/patients?page=2', '/patients/abc'])('keeps internal path %s', (path) => {
    expect(safeRedirectPath(path)).toBe(path)
  })

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '', '/login', '/login?redirect=/x', undefined, ['/a'], '/a\nb'])(
    'falls back for %o',
    (value) => {
      expect(safeRedirectPath(value)).toBe('/dashboard')
    },
  )
})

describe('mapPatientRow', () => {
  it('maps DB columns to the API shape', () => {
    expect(mapPatientRow({
      id: 'id-1',
      patient_code: 'DEMO-P001',
      display_name: 'Ari Demo-001',
      age_group: 'adult',
      is_synthetic: true,
      created_at: '2026-01-01T00:00:00Z',
    })).toEqual({
      id: 'id-1',
      patientCode: 'DEMO-P001',
      displayName: 'Ari Demo-001',
      ageGroup: 'adult',
      isSynthetic: true,
      createdAt: '2026-01-01T00:00:00Z',
    })
  })

  it('normalizes unknown age groups to null', () => {
    expect(mapPatientRow({ id: 'x', patient_code: 'DEMO-P002', display_name: 'x', age_group: 'unknown', is_synthetic: true, created_at: '' }).ageGroup).toBeNull()
  })

  it('totalPages', () => {
    expect(totalPages(0, 20)).toBe(0)
    expect(totalPages(20, 20)).toBe(1)
    expect(totalPages(21, 20)).toBe(2)
  })
})

describe('mapProfileRow', () => {
  it('maps a valid profile', () => {
    expect(mapProfileRow({ id: 'u', full_name: 'Avery Lane, DDS', role: 'dentist', is_active: true })).toEqual({
      id: 'u',
      fullName: 'Avery Lane, DDS',
      role: 'dentist',
      isActive: true,
    })
  })

  it('rejects unknown roles', () => {
    expect(mapProfileRow({ id: 'u', full_name: 'x', role: 'superuser', is_active: true })).toBeNull()
  })
})
