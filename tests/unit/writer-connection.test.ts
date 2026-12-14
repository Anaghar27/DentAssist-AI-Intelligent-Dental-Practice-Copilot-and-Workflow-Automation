import { expect, it } from 'vitest'
import { writerConnectionAllowed } from '../../server/services/writer-connection'

it('allows the restricted Supavisor transaction username only on a verified TLS pooler', () => {
  const url = new URL('postgresql://dentassist_m2_demo.abcdefghijklmnopqrst:synthetic@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=verify-full')
  expect(writerConnectionAllowed(url)).toBe(true)
  for (const [key, value] of [
    ['hostname', 'pooler.supabase.com.example.test'],
    ['port', '5432'],
    ['username', 'postgres.abcdefghijklmnopqrst'],
    ['search', '?sslmode=require'],
    ['search', '?sslmode=verify-full&sslmode=verify-full'],
    ['search', '?sslmode=verify-full&host=localhost'],
    ['search', '?sslmode=verify-full&port=5432'],
    ['search', '?sslmode=verify-full&user=postgres'],
    ['search', '?sslmode=verify-full&password=synthetic-override'],
  ] as const) {
    const invalid = new URL(url)
    invalid[key] = value
    expect(writerConnectionAllowed(invalid)).toBe(false)
  }
})

it('preserves local writer access and requires Supavisor for a remote writer', () => {
  const local = new URL('postgresql://dentassist_m2_local:synthetic@127.0.0.1:54322/postgres')
  expect(writerConnectionAllowed(local)).toBe(true)
  const direct = new URL('postgresql://dentassist_m2_staff:synthetic@db.example.test:5432/postgres?sslmode=verify-full')
  expect(writerConnectionAllowed(direct)).toBe(false)
})
