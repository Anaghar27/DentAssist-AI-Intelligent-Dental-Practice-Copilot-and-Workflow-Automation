import { Pool } from 'pg'
import type { H3Event } from 'h3'
import { ApiError, forbidden, notFound } from '../utils/errors'
import { isSupavisor, writerConnectionAllowed } from './writer-connection'

let pool: Pool | undefined

type Operation = 'reserve' | 'storage' | 'verify' | 'reject' | 'claim' | 'start_run' | 'succeed' | 'fail'

function writerPool(event: H3Event) {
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
    if (!writerConnectionAllowed(connection)) throw new ApiError('UNAVAILABLE')
    const pooled = isSupavisor(connection)
    pool = new Pool({
      connectionString: url, max: pooled ? 2 : 4, idleTimeoutMillis: 10_000, allowExitOnIdle: true,
      connectionTimeoutMillis: 3500, statement_timeout: pooled ? undefined : 5000, query_timeout: 6000,
    })
    // An idle PostgreSQL socket may be closed during a local database restart.
    pool.on('error', () => {})
  }
  return pool
}

export function clinicalWriter(event: H3Event, actor: string, category: 'clinical' | 'insurance' = 'clinical') {
  const connection = writerPool(event)
  return async function write<T>(operation: Operation, payload: Record<string, unknown>): Promise<T> {
    try {
      const result = await connection.query<{ result: T }>(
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
      if (code === 'DA001') throw new ApiError('RATE_LIMITED')
      if (code === '55000') throw new ApiError('CONFLICT')
      throw new ApiError('UNAVAILABLE', 'Draft persistence is unavailable.')
    }
  }
}

type QuotaOperation = 'reserve' | 'complete' | 'download' | 'parse_source' | 'generate' | 'openai_attempt' | 'ask' | 'draft'

export async function consumeResourceQuota(
  event: H3Event, actor: string, category: 'clinical' | 'insurance' | 'knowledge' | 'education', operation: QuotaOperation,
) {
  try {
    await writerPool(event).query('select private.consume_resource_quota($1::uuid, $2::text, $3::text)', [actor, category, operation])
  }
  catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code === '42501') throw forbidden()
    if (code === 'DA001') throw new ApiError('RATE_LIMITED')
    if (code === 'DA002') throw new ApiError('UNAVAILABLE', 'Live inference is disabled.')
    throw new ApiError('UNAVAILABLE', 'Resource quota is unavailable.')
  }
}

export async function saveEducationDraft(event: H3Event, actor: string, key: string, topic: string, content: object) {
  try {
    const result = await writerPool(event).query<{ id: string }>(
      'select private.create_education_draft($1::uuid, $2::uuid, $3::text, $4::jsonb) as id',
      [actor, key, topic, JSON.stringify(content)],
    )
    return result.rows[0]!.id
  }
  catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code === '42501') throw forbidden()
    if (code === '55000') throw new ApiError('CONFLICT')
    if (code === '22023') throw new ApiError('BAD_REQUEST')
    throw new ApiError('UNAVAILABLE', 'Education draft persistence is unavailable.')
  }
}

export async function recordKnowledgeRun(
  event: H3Event, actor: string, task: 'knowledge_embedding' | 'knowledge_answer' | 'education_draft',
  provider: 'mock' | 'openai', model: string, elapsed: number, succeeded: boolean,
) {
  await writerPool(event).query('select private.record_knowledge_run($1::uuid,$2::text,$3::text,$4::text,$5::integer,$6::boolean)',
    [actor, task, provider, model, elapsed, succeeded])
}

export async function openDemoWorkspace(event: H3Event, actor: string, role: string) {
  try {
    await writerPool(event).query('select private.open_demo_workspace($1::uuid, $2::text)', [actor, role])
  }
  catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code === '42501') throw forbidden('This demo session is unavailable.')
    if (code === 'DA001') throw new ApiError('RATE_LIMITED', 'The demo is at capacity. Try again later.')
    throw new ApiError('UNAVAILABLE', 'The demo is unavailable.')
  }
}

export async function demoFixtureSource(event: H3Event, actor: string, category: string, patient: string, fixture: object) {
  try {
    const result = await writerPool(event).query<{ id: string }>(
      'select private.demo_fixture_source($1::uuid, $2::text, $3::uuid, $4::jsonb) as id', [actor, category, patient, JSON.stringify(fixture)],
    )
    return result.rows[0]!.id
  }
  catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code === '42501') throw forbidden()
    if (code === 'DA001') throw new ApiError('RATE_LIMITED')
    throw new ApiError('UNAVAILABLE', 'The fixture source is unavailable.')
  }
}
