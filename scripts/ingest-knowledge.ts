import { readFile, realpath } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import pg from 'pg'
import { assertLoopbackUrl, getLocalSupabase, loadDotEnv } from './lib/local-supabase'
import { embedWithOpenAI } from '../server/providers/knowledge-ai'
import { EMBEDDING_MODEL, MOCK_SPACE, OPENAI_SPACE, mockEmbedding, sha256, splitSection, validateVector } from '../server/services/knowledge-core'

const policy = 'https://www.nidcr.nih.gov/about-us/web-policies'
const itemSchema = z.object({
  source_key: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  title: z.string().min(4).max(160),
  publisher: z.string().min(4).max(100),
  source_url: z.string().regex(/^https:\/\/www\.nidcr\.nih\.gov\/health-info\/[a-z0-9-]+$/).nullable(),
  audience: z.enum(['public', 'staff_only']),
  section_title: z.string().min(3).max(100),
  retrieved_at: z.iso.date(),
  license_notes: z.string().min(20).max(500),
  reuse_basis: z.enum([policy, 'Original repository material']),
  local_text_path: z.string().regex(/^data\/knowledge\/[a-z0-9-]+\.txt$/),
  content_sha256: z.hash('sha256', { enc: 'hex' }),
  source_revision: z.number().int().positive(),
  active: z.boolean(),
  category: z.string().min(3).max(100),
  language: z.literal('en'),
}).strict()

export async function readCorpus() {
  const root = await realpath('data/knowledge')
  const raw = await readFile('data/knowledge-manifest.json', 'utf8')
  const manifest = z.array(itemSchema).min(1).max(30).parse(JSON.parse(raw))
  const keys = new Set<string>()
  const texts = await Promise.all(manifest.map(async (item) => {
    if (keys.has(item.source_key) || item.local_text_path !== 'data/knowledge/' + item.source_key + '.txt'
      || (item.audience === 'public'
        ? !item.source_url || item.reuse_basis !== policy || item.publisher !== 'National Institute of Dental and Craniofacial Research'
        : item.source_url !== null || !item.title.startsWith('Fictional Clinic Policy:') || item.reuse_basis !== 'Original repository material')) {
      throw new Error('Manifest provenance validation failed')
    }
    keys.add(item.source_key)
    const path = await realpath(resolve(item.local_text_path))
    if (!path.startsWith(root + sep)) throw new Error('Invalid corpus path')
    const bytes = await readFile(path)
    if (bytes.length > 100_000 || sha256(bytes) !== item.content_sha256) throw new Error('Corpus checksum mismatch')
    const chunks = splitSection(bytes.toString('utf8'))
    if (!chunks.length) throw new Error('Empty source')
    const { active, ...metadata } = item
    return { ...metadata, active, chunks, revisionDigest: sha256(JSON.stringify({ chunker: 1, ...metadata })) }
  }))
  return { digest: sha256(raw), texts }
}

const { values } = parseArgs({
  options: {
    'apply': { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'live': { type: 'boolean' },
    'source': { type: 'string', multiple: true }, 'max-batches': { type: 'string' }, 'max-input-tokens': { type: 'string' },
  },
})

async function run() {
  const corpus = await readCorpus()
  const selection = values.source
  const sources = corpus.texts.filter(source => !selection || selection.includes(source.source_key))
  if (!sources.length || (selection && new Set(selection).size !== sources.length)) throw new Error('Invalid manifest selection')
  console.log(JSON.stringify({ manifest: corpus.digest, sources: sources.length, chunks: sources.reduce((n, item) => n + item.chunks.length, 0) }))
  if (!values.apply || values['dry-run']) return
  loadDotEnv()
  const apiKey = process.env.NUXT_OPENAI_API_KEY
  const batchLimit = Number(values['max-batches'])
  const tokenLimit = Number(values['max-input-tokens'])
  if (values.live && (!apiKey || process.env.NUXT_INFERENCE_DISABLED === 'true'
    || (process.env.NUXT_OPENAI_EMBEDDING_MODEL ?? EMBEDDING_MODEL) !== EMBEDDING_MODEL
    || !Number.isSafeInteger(batchLimit) || batchLimit < 1 || !Number.isSafeInteger(tokenLimit) || tokenLimit < 1)) {
    throw new Error('Live ingestion requires operator-supplied limits and an enabled OpenAI key')
  }
  const space = values.live ? OPENAI_SPACE : MOCK_SPACE
  const { databaseUrl } = getLocalSupabase()
  if (!databaseUrl) throw new Error('Local operator connection unavailable')
  assertLoopbackUrl(databaseUrl)
  const connection = new pg.Client({ connectionString: databaseUrl })
  const admission = values.live ? new pg.Pool({ connectionString: databaseUrl, max: 1 }) : null
  await connection.connect()
  try {
    await connection.query('begin')
    await connection.query('select pg_advisory_xact_lock(hashtext(\'dentassist-knowledge-ingest\'))')
    const pending = new Map<string, string>()
    const vectors = new Map<string, readonly number[]>()
    const fresh = []
    for (const source of sources) {
      if (!source.active) continue
      const latest = await connection.query<{ source_revision: number, revision_digest: string }>(
        'select source_revision,revision_digest from public.knowledge_sources where logical_key=$1 order by source_revision desc limit 1',
        [source.source_key],
      )
      const prior = latest.rows[0]
      if (prior && (prior.source_revision > source.source_revision
        || (prior.source_revision === source.source_revision && prior.revision_digest !== source.revisionDigest))) {
        throw new Error('Use a new revision for changed or superseded evidence')
      }
      const existing = await connection.query<{ source_revision: number, revision_digest: string }>(
        'select source_revision,revision_digest from public.knowledge_sources where logical_key=$1 and embedding_space=$2 order by source_revision desc',
        [source.source_key, space],
      )
      if (existing.rows.some(row => row.revision_digest === source.revisionDigest)) continue
      if (existing.rows.some(row => row.source_revision >= source.source_revision)) throw new Error('Bump the changed source revision')
      fresh.push(source)
      for (const chunk of source.chunks) {
        const cached = await connection.query<{ vector: string }>(
          'select embedding::text as vector from public.knowledge_chunks where checksum=$1 and content=$2 and embedding_model=$3 and embedding is not null limit 1',
          [chunk.checksum, chunk.content, space],
        )
        if (cached.rows[0]) vectors.set(chunk.checksum, validateVector(JSON.parse(cached.rows[0].vector)))
        else pending.set(chunk.checksum, chunk.content)
      }
    }
    const items = [...pending]
    const tokenCeiling = items.reduce((n, [, text]) => n + Buffer.byteLength(text), 0)
    const batches = Math.ceil(items.length / 32)
    if (values.live && (batches > batchLimit || tokenCeiling > tokenLimit)) throw new Error('Approved embedding budget would be exceeded')
    for (let start = 0; start < items.length; start += 32) {
      const batch = items.slice(start, start + 32)
      if (admission) await admission.query('select private.admit_knowledge_ingest_batch()')
      const embedded = values.live
        ? await embedWithOpenAI(apiKey!, batch.map(([, text]) => text), 15000)
        : batch.map(([, text]) => mockEmbedding(text))
      batch.forEach(([checksum], index) => vectors.set(checksum, embedded[index]!))
    }
    for (const source of fresh) {
      const result = await connection.query<{ id: string }>(`
        insert into public.knowledge_sources
          (source_key,logical_key,revision_digest,source_revision,embedding_space,title,source_url,publisher,audience,license_notes,reuse_basis,category,language,retrieved_at,content_hash,is_active)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,false) returning id
      `, [source.source_key + '.r' + sha256(source.revisionDigest + space), source.source_key, source.revisionDigest,
        source.source_revision, space, source.title, source.source_url ?? 'https://internal.invalid/fictional/' + source.source_key,
        source.publisher, source.audience, source.license_notes, source.reuse_basis, source.category, source.language,
        source.retrieved_at, source.content_sha256])
      for (const [index, chunk] of source.chunks.entries()) {
        await connection.query(`
          insert into public.knowledge_chunks (source_id,chunk_index,section_title,content,embedding,embedding_model,token_count,checksum)
          values ($1,$2,$3,$4,$5,$6,$7,$8)
        `, [result.rows[0]!.id, index, source.section_title, chunk.content, JSON.stringify(vectors.get(chunk.checksum)), space, chunk.tokens, chunk.checksum])
      }
    }
    for (const source of sources) {
      await connection.query('update public.knowledge_sources set is_active=false where logical_key=$1 and is_active and (not $2 or source_revision<$3)',
        [source.source_key, source.active, source.source_revision])
      if (source.active) await connection.query('update public.knowledge_sources set is_active=true where logical_key=$1 and embedding_space=$2 and revision_digest=$3 and not is_active',
        [source.source_key, space, source.revisionDigest])
    }
    if (!selection) await connection.query('update public.knowledge_sources set is_active=false where not (logical_key=any($1::text[])) and is_active', [sources.map(source => source.source_key)])
    await connection.query('commit')
    console.log(JSON.stringify({ space, activated: sources.filter(source => source.active).length, newRevisions: fresh.length, newEmbeddings: pending.size, paidBatches: values.live ? batches : 0 }))
  }
  catch (error) {
    await connection.query('rollback')
    throw error
  }
  finally {
    await connection.end()
    await admission?.end()
  }
}

run().catch(() => {
  console.error('Knowledge ingestion failed. Check the manifest, revision, local connection, and configured budget.')
  process.exitCode = 1
})
