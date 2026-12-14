import { readFile, realpath } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { z } from 'zod'
import { sha256, splitSection } from '../../server/services/knowledge-core'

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
