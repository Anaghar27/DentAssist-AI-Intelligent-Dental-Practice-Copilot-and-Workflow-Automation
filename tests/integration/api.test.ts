// REAL HTTP tests against the production build (.output) started by global-setup.ts, using
// session cookies produced by a genuine Supabase sign-in (same @supabase/ssr cookie format as the
// Nuxt app). No mocks.
import { beforeAll, describe, expect, inject, it } from 'vitest'
import type { ApiFailure, ApiSuccess } from '../../shared/types/api'
import type { PatientListData, PatientSummary, StaffProfile } from '../../shared/types/domain'
import { sessionCookieFor, type StaffKey } from './helpers/clients'

const baseUrl = inject('apiBaseUrl')
const cookies = {} as Record<StaffKey, string>

beforeAll(async () => {
  if (!baseUrl) throw new Error('Production build not found. Run `npm run build` before `npm run test:integration`.')
  for (const key of ['dentist', 'assistant', 'admin_staff', 'practice_admin', 'inactive', 'no_profile'] as const) {
    cookies[key] = await sessionCookieFor(key)
  }
})

async function get(path: string, cookie?: string) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: cookie ? { cookie } : {},
    redirect: 'manual',
  })
  const text = await response.text()
  let body: unknown
  try {
    body = JSON.parse(text)
  }
  catch {
    body = text
  }
  return { response, body, text }
}

function expectFailure(body: unknown, code: string) {
  const failure = body as ApiFailure
  expect(failure.success).toBe(false)
  expect(failure.error.code).toBe(code)
  expect(typeof failure.error.message).toBe('string')
  expect(typeof failure.requestId).toBe('string')
}

function expectNoLeaks(text: string) {
  expect(text).not.toMatch(/stack|at \w+ \(|node_modules|PGRST|postgres|sb_secret_/i)
}

describe('GET /api/health', () => {
  it('returns basic status with no secrets and no-store caching', async () => {
    const { response, body, text } = await get('/api/health')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(body).toMatchObject({ success: true, data: { status: 'ok', service: 'dentassist-ai' } })
    expect(Object.keys((body as ApiSuccess<object>).data).sort()).toEqual(['service', 'status', 'time'])
    expectNoLeaks(text)
  })
})

describe('GET /api/auth/me', () => {
  it('401 without a session', async () => {
    const { response, body, text } = await get('/api/auth/me')
    expect(response.status).toBe(401)
    expectFailure(body, 'UNAUTHENTICATED')
    expectNoLeaks(text)
  })

  it('401 with a forged/invalid session cookie', async () => {
    const forged = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify({ access_token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bad', refresh_token: 'x', token_type: 'bearer', expires_at: 9999999999, user: { id: 'x' } })).toString('base64url')}`
    const { response, body } = await get('/api/auth/me', forged)
    expect(response.status).toBe(401)
    expectFailure(body, 'UNAUTHENTICATED')
  })

  it.each(['dentist', 'assistant', 'admin_staff', 'practice_admin'] as const)('200 for %s with id, fullName, role, isActive', async (role) => {
    const { response, body } = await get('/api/auth/me', cookies[role])
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    const data = (body as ApiSuccess<StaffProfile>).data
    expect(Object.keys(data).sort()).toEqual(['fullName', 'id', 'isActive', 'role'])
    expect(data.role).toBe(role)
    expect(data.isActive).toBe(true)
  })

  it.each(['inactive', 'no_profile'] as const)('403 for %s account', async (key) => {
    const { response, body } = await get('/api/auth/me', cookies[key])
    expect(response.status).toBe(403)
    expectFailure(body, 'FORBIDDEN')
  })
})

describe('GET /api/patients', () => {
  it('401 anonymous', async () => {
    const { response, body } = await get('/api/patients')
    expect(response.status).toBe(401)
    expectFailure(body, 'UNAUTHENTICATED')
  })

  it('403 inactive', async () => {
    const { response } = await get('/api/patients', cookies.inactive)
    expect(response.status).toBe(403)
  })

  it.each(['dentist', 'assistant', 'admin_staff', 'practice_admin'] as const)('200 for %s with default page size 20', async (role) => {
    const { response, body } = await get('/api/patients', cookies[role])
    expect(response.status).toBe(200)
    const data = (body as ApiSuccess<PatientListData>).data
    expect(data.items).toHaveLength(20)
    expect(data.pagination).toEqual({ page: 1, pageSize: 20, total: 20, totalPages: 1 })
    expect(data.items[0]).toMatchObject({ patientCode: 'DEMO-P001', isSynthetic: true })
  })

  it('paginates', async () => {
    const { body } = await get('/api/patients?page=2&pageSize=5', cookies.dentist)
    const data = (body as ApiSuccess<PatientListData>).data
    expect(data.items.map(p => p.patientCode)).toEqual(['DEMO-P006', 'DEMO-P007', 'DEMO-P008', 'DEMO-P009', 'DEMO-P010'])
    expect(data.pagination).toEqual({ page: 2, pageSize: 5, total: 20, totalPages: 4 })
  })

  it('returns an empty page beyond the end', async () => {
    const { response, body } = await get('/api/patients?page=50', cookies.dentist)
    expect(response.status).toBe(200)
    expect((body as ApiSuccess<PatientListData>).data.items).toEqual([])
  })

  it.each(['page=0', 'pageSize=0', 'pageSize=101', 'page=abc', 'page=1.5', 'unexpected=1', 'page=1&page=2'])('400 for invalid query %s', async (query) => {
    const { response, body, text } = await get(`/api/patients?${query}`, cookies.dentist)
    expect(response.status).toBe(400)
    expectFailure(body, 'BAD_REQUEST')
    expectNoLeaks(text)
  })
})

describe('GET /api/patients/:id', () => {
  let patientId: string

  beforeAll(async () => {
    const { body } = await get('/api/patients?pageSize=1', cookies.dentist)
    patientId = (body as ApiSuccess<PatientListData>).data.items[0]!.id
  })

  it('200 for an authorized patient', async () => {
    const { response, body } = await get(`/api/patients/${patientId}`, cookies.admin_staff)
    expect(response.status).toBe(200)
    expect((body as ApiSuccess<PatientSummary>).data).toMatchObject({ id: patientId, patientCode: 'DEMO-P001' })
  })

  it('400 for a non-UUID id', async () => {
    const { response, body } = await get('/api/patients/not-a-uuid', cookies.dentist)
    expect(response.status).toBe(400)
    expectFailure(body, 'BAD_REQUEST')
  })

  it('404 for a missing patient', async () => {
    const { response, body } = await get('/api/patients/7b0c2f9e-3a51-4d8e-9a8a-1f2b3c4d5e6f', cookies.dentist)
    expect(response.status).toBe(404)
    expectFailure(body, 'NOT_FOUND')
  })

  it('401 anonymous and 403 inactive', async () => {
    expect((await get(`/api/patients/${patientId}`)).response.status).toBe(401)
    expect((await get(`/api/patients/${patientId}`, cookies.inactive)).response.status).toBe(403)
  })
})

describe('other routes', () => {
  it('unknown API routes return a 404 envelope', async () => {
    const { response, body } = await get('/api/does-not-exist', cookies.dentist)
    expect(response.status).toBe(404)
    expectFailure(body, 'NOT_FOUND')
  })

  it('anonymous /dashboard and /patients are redirected to /login', async () => {
    for (const path of ['/dashboard', '/patients']) {
      const { response } = await get(path)
      expect([302, 307]).toContain(response.status)
      expect(response.headers.get('location')).toMatch(/^\/login\?redirect=/)
    }
  })

  it('signed-in staff can load /dashboard server-side with their identity', async () => {
    const { response, text } = await get('/dashboard', cookies.practice_admin)
    expect(response.status).toBe(200)
    expect(text).toContain('Riley Chen')
    expect(text).toContain('Audit log')
  })

  it('role-aware navigation: admin_staff sees insurance, not clinical', async () => {
    const { text } = await get('/dashboard', cookies.admin_staff)
    expect(text).toContain('Insurance processing')
    expect(text).not.toContain('Clinical documentation')
    expect(text).not.toContain('Audit log')
  })

  it('inactive staff are sent to /login with no-access reason', async () => {
    const { response } = await get('/dashboard', cookies.inactive)
    expect([302, 307]).toContain(response.status)
    expect(response.headers.get('location')).toContain('reason=no-access')
  })

  it('public landing page renders the synthetic-data notice', async () => {
    const { response, text } = await get('/')
    expect(response.status).toBe(200)
    expect(text).toContain('Synthetic demo.')
  })
})
