import { randomBytes } from 'node:crypto'
import { Client } from 'pg'
import { assertLoopbackUrl, getLocalSupabase } from './local-supabase'

export async function provisionLocalWriter(name: string, databaseUrl = getLocalSupabase().databaseUrl) {
  if (!/^dentassist_m2_[a-z\d_]{1,32}$/.test(name) || !databaseUrl) throw new Error('A local database and a dedicated M2 writer name are required.')
  assertLoopbackUrl(databaseUrl)
  const password = randomBytes(24).toString('hex')
  const client = new Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    await client.query('begin')
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [name])
    const role = await client.query('select 1 from pg_roles where rolname = $1', [name])
    await client.query(`${role.rowCount ? 'alter' : 'create'} role ${name} login password '${password}' nosuperuser nocreatedb nocreaterole noreplication nobypassrls`)
    await client.query(`grant dentassist_clinical_writer to ${name}`)
    await client.query('commit')
  }
  finally {
    await client.end()
  }
  const url = new URL(databaseUrl)
  url.username = name
  url.password = password
  return url.toString()
}
