import { Pool } from 'pg'
import type { H3Event } from 'h3'
import { ApiError, forbidden, notFound } from '../utils/errors'

let pool: Pool | undefined

type Operation = 'reserve' | 'storage' | 'verify' | 'reject' | 'claim' | 'start_run' | 'succeed' | 'fail'

export function clinicalWriter(event: H3Event, actor: string, category: 'clinical' | 'insurance' = 'clinical') {
  const url = useRuntimeConfig(event).clinicalWriterUrl
  if (!url) throw new ApiError('UNAVAILABLE')
  if (!pool) {
    let connection: URL
    try {
      connection = new URL(url)
    }
    catch {
      throw new ApiError('UNAVAILABLE')
    }
    if (!['postgres:', 'postgresql:'].includes(connection.protocol)
      || !/^dentassist_m2_[a-z\d_]+$/.test(connection.username)
      || !connection.password
      || (!['localhost', '127.0.0.1', '[::1]'].includes(connection.hostname) && connection.searchParams.get('sslmode') !== 'verify-full')) {
      throw new ApiError('UNAVAILABLE')
    }
    pool = new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 3500, statement_timeout: 5000, query_timeout: 6000 })
    // An idle PostgreSQL socket may be closed during a local database restart.
    pool.on('error', () => {})
  }
  return async function write<T>(operation: Operation, payload: Record<string, unknown>): Promise<T> {
    try {
      const result = await pool!.query<{ result: T }>(
        category === 'clinical'
          ? 'select private.clinical_write($1::uuid, $2::text, $3::jsonb) as result'
          : 'select private.insurance_write($1::uuid, $2::text, $3::jsonb) as result',
        [actor, operation, JSON.stringify(payload)],
      )
      return result.rows[0]!.result
    }
    catch (error) {
      const code = (error as { code?: string } | null)?.code
      if (code === '42501') throw forbidden()
      if (code === 'P0002') throw notFound()
      if (code === '55000') throw new ApiError('CONFLICT')
      throw new ApiError('UNAVAILABLE', 'Draft persistence is unavailable.')
    }
  }
}
