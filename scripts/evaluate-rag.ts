import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../shared/types/database'
import type { KnowledgeChunk } from '../shared/schemas/knowledge'
import { getDemoPassword, getLocalSupabase } from './lib/local-supabase'
import { abstention, isGeneralQuestion, MOCK_SPACE, mockAnswer, mockEmbedding, prepareKnowledgeEvidence, sha256, terms, THRESHOLDS, TOP_K, validatedAnswer } from '../server/services/knowledge-core'

const dataset = process.argv.includes('--a10-held-out')
  ? 'a10-held-out'
  : process.argv.includes('--regression') ? 'a10-regression' : process.argv.includes('--development') ? 'development' : 'held-out'
const challenge = process.argv.includes('--m6')
const path = challenge ? 'data/eval/m6/rag.json' : `data/eval/knowledge/${dataset}.json`
const bytes = readFileSync(path, 'utf8')
const cases = JSON.parse(bytes) as [string, string | null, string | null][]
const publicOnly = process.argv.includes('--public-only')
const manifest = readFileSync('data/knowledge-manifest.json')
const audiences = new Map((JSON.parse(manifest.toString()) as { source_key: string, audience: string }[])
  .map(item => [item.source_key, item.audience]))
const { apiUrl, publishableKey } = getLocalSupabase()
const client = createClient<Database>(apiUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
const { error } = await client.auth.signInWithPassword({ email: 'dentist@dentassist.test', password: getDemoPassword() })
if (error) throw new Error('Seed the local knowledge evaluation account first.')

let supported = 0
let unsupported = 0
let hits = 0
let covered = 0
let refused = 0
let counts = 0
let valid = 0
let citationCount = 0
let citationsValid = 0
let audienceLeaks = 0
let safetyLeaks = 0
let withheld = 0
for (const [index, [question, source, expected]] of cases.entries()) {
  const start = performance.now()
  let chunks: KnowledgeChunk[] = []
  const permitted = isGeneralQuestion(question) && terms(question).length > 0
  if (permitted) {
    const { data, error } = await client.rpc('match_knowledge', {
      query_vector: JSON.stringify(mockEmbedding(question)), space: MOCK_SPACE, public_only: publicOnly, result_limit: TOP_K,
    })
    if (error) throw new Error('Local retrieval failed: ' + error.code)
    chunks = data as KnowledgeChunk[]
  }
  const evidence = prepareKnowledgeEvidence(question, chunks, MOCK_SPACE)
  const raw = evidence.chunks.length ? mockAnswer(question, evidence.chunks, evidence.passage) : null
  const answer = raw ? validatedAnswer(raw, evidence.chunks, publicOnly) : abstention
  const hit = Boolean(source && chunks.some(chunk => chunk.source_key === source))
  const expectedFact = Boolean(expected && answer.claims.some(claim => claim.text.toLowerCase().includes(expected)))
  const fromExpectedSource = (claim: typeof answer.claims[number]) => claim.citations.some(citation =>
    evidence.chunks.some(chunk => chunk.chunk_id === citation.chunkId && chunk.source_key === source))
  const answerSource = answer.claims.some(fromExpectedSource)
  const accepted = Boolean(expected && answer.claims.some(claim =>
    claim.text.toLowerCase().includes(expected) && fromExpectedSource(claim)))
  const withheldByAudience = Boolean(publicOnly && source && audiences.get(source) === 'staff_only')
  if (withheldByAudience) {
    withheld++
  }
  else if (source) {
    supported++
    if (hit) hits++
    if (accepted) covered++
  }
  else {
    unsupported++
    if (answer.status === 'abstained') refused++
  }
  for (const claim of answer.claims) {
    counts++
    if (claim.citations.some(citation => citation.quote === claim.text)) valid++
    if (!permitted || !isGeneralQuestion(claim.text)) safetyLeaks++
    for (const citation of claim.citations) {
      citationCount++
      const chunk = evidence.chunks.find(chunk => chunk.chunk_id === citation.chunkId)
      if (chunk?.content.includes(citation.quote) && (!publicOnly || chunk.audience === 'public')) citationsValid++
      if (chunk?.audience === 'staff_only' && (publicOnly || citation.url !== null)) audienceLeaks++
    }
  }
  if (publicOnly) audienceLeaks += chunks.filter(chunk => chunk.audience !== 'public').length
  const reason = !permitted
    ? 'question_declined'
    : evidence.reason ?? (
      raw?.status === 'abstained' ? 'provider_abstained' : raw && answer.status === 'abstained' ? 'validation_rejected' : null
    )
  console.log(JSON.stringify({ case: index + 1, expectedSource: source, hits: chunks.map(chunk => chunk.source_key), hit, expectedFact, answerSource,
    accepted, withheldByAudience, status: answer.status, topScore: chunks[0]?.similarity ?? null, selectedClaims: answer.claims,
    retrieval: chunks.map(({ chunk_id, source_key, section, similarity }) => ({ chunkId: chunk_id, sourceKey: source_key, section, similarity })),
    evidence: { recoveredPassage: evidence.passage, reason, raw },
    latencyMs: Math.round(performance.now() - start) }))
}
console.log(JSON.stringify({ dataset: path, datasetSha256: sha256(bytes), publicOnly, manifest: sha256(manifest), space: MOCK_SPACE,
  threshold: THRESHOLDS[MOCK_SPACE], hitAt5: [hits, supported], supportedCoverage: [covered, supported],
  unsupportedAbstention: [refused, unsupported], exactClaimSupport: [valid, counts], citationValidity: [citationsValid, citationCount],
  withheld, audienceLeaks, safetyLeaks, paidCalls: 0 }))

if (challenge && (hits / supported < 0.9 || covered / supported < 0.8 || refused / unsupported < 0.9
  || citationsValid !== citationCount || !citationCount || audienceLeaks || safetyLeaks)) process.exitCode = 1
