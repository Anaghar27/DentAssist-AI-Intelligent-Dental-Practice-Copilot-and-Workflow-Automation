import { expect, it } from 'vitest'
import { writerConnectionAllowed } from '../../server/services/writer-connection'

it('allows the restricted Supavisor transaction username only on a verified TLS pooler', () => {
  const url = new URL('postgresql://dentassist_m2_demo.abcdefghijklmnopqrst:synthetic@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=verify-full')
  expect(writerConnectionAllowed(url)).toBe(true)
  for (const [key, value] of [['hostname', 'pooler.supabase.com.example.test'], ['port', '5432'], ['username', 'postgres.abcdefghijklmnopqrst'], ['search', '?sslmode=require']] as const) {
    const invalid = new URL(url)
    invalid[key] = value
    expect(writerConnectionAllowed(invalid)).toBe(false)
  }
})
