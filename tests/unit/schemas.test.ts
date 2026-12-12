import { describe, expect, it } from 'vitest'
import { loginFormSchema } from '../../shared/schemas/auth'
import { DEFAULT_PAGE_SIZE, paginationQuerySchema } from '../../shared/schemas/pagination'
import { uuidParamSchema } from '../../shared/schemas/params'

describe('paginationQuerySchema', () => {
  it('defaults to page 1 and page size 20', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: DEFAULT_PAGE_SIZE })
    expect(DEFAULT_PAGE_SIZE).toBe(20)
  })

  it('coerces valid query strings', () => {
    expect(paginationQuerySchema.parse({ page: '3', pageSize: '50' })).toEqual({ page: 3, pageSize: 50 })
  })

  it.each([
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: 'abc' },
    { page: '' },
    { pageSize: '0' },
    { pageSize: '101' },
    { page: ['1', '2'] },
    { page: '10001' },
    { extra: '1' },
  ])('rejects %o', (query) => {
    expect(paginationQuerySchema.safeParse(query).success).toBe(false)
  })
})

describe('uuidParamSchema', () => {
  it('accepts a UUID', () => {
    expect(uuidParamSchema.safeParse({ id: '7b0c2f9e-3a51-4d8e-9a8a-1f2b3c4d5e6f' }).success).toBe(true)
  })

  it.each(['', 'abc', '1', '7b0c2f9e-3a51-4d8e-9a8a-1f2b3c4d5e6', '\' or 1=1 --', undefined])('rejects %s', (id) => {
    expect(uuidParamSchema.safeParse({ id }).success).toBe(false)
  })
})

describe('loginFormSchema', () => {
  it('requires a valid email and a password', () => {
    expect(loginFormSchema.safeParse({ email: 'dentist@dentassist.test', password: 'x' }).success).toBe(true)
    expect(loginFormSchema.safeParse({ email: 'not-an-email', password: 'x' }).success).toBe(false)
    expect(loginFormSchema.safeParse({ email: 'dentist@dentassist.test', password: '' }).success).toBe(false)
  })
})
