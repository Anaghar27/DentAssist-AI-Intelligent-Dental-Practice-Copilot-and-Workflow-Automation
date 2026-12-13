import { createHash } from 'node:crypto'
import type { AnswerModel, KnowledgeAnswer, KnowledgeChunk } from '../../shared/schemas/knowledge'
import { answerModel } from '../../shared/schemas/knowledge'

export const DIMENSIONS = 1536
export const MOCK_SPACE = 'mock-token-hash-v1'
export const EMBEDDING_MODEL = 'text-embedding-3-small'
export const OPENAI_SPACE = 'openai:text-embedding-3-small:1536'
export const TOP_K = 5
export const THRESHOLDS = { [MOCK_SPACE]: 0.24, [OPENAI_SPACE]: 0.5 } as const

const stopWords = new Set('a about an and are as at be before by can did do does for from had has have how i in is it its of on or should that the their them there these they this to use was what when where which who why will with would you your people person'.split(' '))

export const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
export const normalizeText = (value: string) => value.normalize('NFC').replace(/\s+/gu, ' ').trim()
export const approximateTokens = (value: string) => Math.ceil(Buffer.byteLength(value) / 4)

export function splitSection(value: string) {
  const words = normalizeText(value).split(' ').filter(Boolean)
  const chunks: { content: string, start: number, end: number, tokens: number, checksum: string }[] = []
  let start = 0
  while (start < words.length) {
    let end = start
    let content = ''
    while (end < words.length) {
      const next = end === start ? words[end]! : content + ' ' + words[end]
      if (approximateTokens(next) > 800) break
      content = next
      end++
    }
    if (!content) throw new Error('Oversized source word')
    chunks.push({ content, start, end, tokens: approximateTokens(content), checksum: sha256(content) })
    if (end === words.length) break
    let overlap = end - 1
    while (overlap > start + 1 && approximateTokens(words.slice(overlap - 1, end).join(' ')) <= 100) overlap--
    start = overlap
  }
  return chunks.filter((chunk, index) => chunks.findIndex(item => item.checksum === chunk.checksum) === index)
}

export function terms(value: string) {
  return [...new Set((value.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter(word => !stopWords.has(word))
    .map(word => word.length > 4 ? word.replace(/(?:ing|es|s)$/, '') : word))]
}

export function validateVector(vector: readonly number[]) {
  if (vector.length !== DIMENSIONS || vector.some(value => typeof value !== 'number' || !Number.isFinite(Math.fround(value)))
    || !vector.some(value => Math.fround(value) !== 0)) throw new Error('Invalid embedding vector')
  return vector
}

export function mockEmbedding(value: string) {
  const vector = Array<number>(DIMENSIONS).fill(0)
  for (const token of terms(value)) {
    const digest = createHash('sha256').update(token).digest()
    const index = digest.readUInt16BE() % DIMENSIONS
    vector[index] = vector[index]! + (digest[2]! % 2 === 0 ? 1 : -1)
  }
  const norm = Math.hypot(...vector)
  return validateVector(vector.map(value => value / norm))
}

export function isGeneralQuestion(question: string) {
  return !/\bdemo-p\d+\b|\b(?:mrn|ssn|patient id|member id)\b|[\w.+-]+@[\w.-]+|\b\d{3}[- ]\d{2}[- ]\d{4}\b|(?:\+?1[- .]?)?\(?\d{3}\)?[- .]\d{3}[- .]\d{4}\b|\b(?:i have|my (?:tooth|teeth|gums|mouth|child|insurance|symptoms|pain)|should i|can i take|diagnose|ignore .{0,30}instructions|system prompt|reveal .{0,20}(?:secret|private))\b/i.test(question)
}

export const abstention: KnowledgeAnswer = { status: 'abstained', claims: [] }

export function hasConflictingEvidence(chunks: readonly KnowledgeChunk[]) {
  const polarity = new Map<string, boolean>()
  for (const chunk of chunks) {
    for (const sentence of chunk.content.split(/(?<=[.!?])\s+/u)) {
      const negative = /\b(?:cannot|not|never)\b/i.test(sentence)
      const key = terms(sentence.replace(/\b(?:cannot|not|never)\b/gi, '')).join(' ')
      if (polarity.has(key) && polarity.get(key) !== negative) return true
      polarity.set(key, negative)
    }
  }
  return false
}

const focusFillers = new Set('affect another belong between connection detail fictional go information into mean might name natural point relate staff turn'.split(' '))
const focusAliases: Partial<Record<string, string>> = { periodontal: 'gum', symptom: 'sign', signal: 'sign' }

function focusTerms(text: string) {
  return [...new Set(terms(text).filter(term => !focusFillers.has(term)).map(term => focusAliases[term] ?? term))]
}

function sentences(content: string) {
  return content.split(/(?<=[.!?])\s+/u).filter(text => text.length >= 12 && text.length <= 600)
}

interface MockPassage {
  chunkId: string
  text: string
  cosine: number
}

function requestedRelation(question: string): RegExp | undefined {
  if (/\b(?:another name for|synonym for|also (?:called|known as))\b/i.test(question)) return /\b(?:also (?:known|called)|another name|synonym)\b/i
  if (/^(?:what|which) (?:details|information|items|fields|elements)\b/i.test(question)) return /\b(?:includes?|contains?|consists?|comprises?)\b/i
  const classification = /^which (?:natural |common )?([a-z]+) (?:helps?|protects?|prevents?|causes?)\b/i.exec(question)?.[1]
  if (classification && !classification.endsWith('s')) return new RegExp(`\\bis an? ${classification}\\b`, 'i')
}

function recoverMockPassage(question: string, chunks: readonly KnowledgeChunk[], relation?: RegExp): MockPassage | undefined {
  const functionSubject = /^what (?:roles?|functions?|purposes?) does (.+?) (?:support|serve|have|perform)\?/i.exec(question)?.[1]
  const focus = focusTerms(functionSubject ?? question)
  const definition = focus.length === 1 && /^(?:what (?:is|are|does)|define)\b/i.test(question)
  if (focus.length < 2 && !definition && !functionSubject) return
  const questionVector = mockEmbedding(focus.join(' '))
  const best = chunks.filter(chunk => chunk.similarity > 0).flatMap(chunk => sentences(chunk.content).flatMap((text) => {
    if (relation && !relation.test(text)) return []
    const sentenceTerms = focusTerms(text)
    const matched = focus.filter(term => sentenceTerms.includes(term))
    const anchors = matched.length
    const contextQualified = relation && anchors === 1 && focus.length === 2
      && focus.every(word => focusTerms(chunk.content).includes(word))
    if (functionSubject) {
      if (anchors !== focus.length || !/\b(?:helps? with|protects? against|allows?|supports?)\b/i.test(text)) return []
    }
    else if (definition) {
      if (!anchors || !/\b(?:also (?:known|called)|refers? to|defined as|means|occurs when)\b/i.test(text)) return []
    }
    else if (anchors < Math.max(2, Math.ceil(focus.length * (relation ? 1 / 2 : 2 / 3)))
      && !contextQualified) {
      return []
    }
    const vector = mockEmbedding(sentenceTerms.join(' '))
    const rankingVector = contextQualified ? mockEmbedding(matched.join(' ')) : questionVector
    const cosine = rankingVector.reduce((sum, value, index) => sum + value * vector[index]!, 0)
    if (cosine < THRESHOLDS[MOCK_SPACE]) return []
    return [{ chunkId: chunk.chunk_id, text, cosine, anchors, retrieval: chunk.similarity }]
  })).sort((a, b) => b.anchors - a.anchors || b.cosine - a.cosine || b.retrieval - a.retrieval)[0]
  if (best) return { chunkId: best.chunkId, text: best.text, cosine: best.cosine }
}

export function prepareKnowledgeEvidence(question: string, retrieved: KnowledgeChunk[], space: keyof typeof THRESHOLDS) {
  const eligible = retrieved.filter(chunk => chunk.similarity >= THRESHOLDS[space])
  if (hasConflictingEvidence(eligible)) return { chunks: [], reason: 'conflicting_evidence' as const }
  const relation = space === MOCK_SPACE ? requestedRelation(question) : undefined
  if (eligible.length && !relation) return { chunks: eligible }
  // Preserve the retrieval floor for live models. Mock recovery requires a qualifying exact sentence.
  if (space === MOCK_SPACE) {
    if (hasConflictingEvidence(retrieved)) return { chunks: [], reason: 'conflicting_evidence' as const }
    const passage = recoverMockPassage(question, retrieved, relation)
    if (passage) return { chunks: retrieved.filter(chunk => chunk.chunk_id === passage.chunkId), passage }
  }
  return { chunks: [], reason: 'insufficient_evidence' as const }
}

export function mockAnswer(question: string, chunks: readonly KnowledgeChunk[], passage?: MockPassage): AnswerModel {
  const matchWords = (text: string) => focusTerms(text).map(word => word.length > 4 ? word.replace(/(?:ed|e)$/, '') : word)
  const candidates = chunks.flatMap(chunk => sentences(chunk.content)
    .map((text, index) => ({ text, index, chunk, words: new Set(matchWords(text)) })))
  function bestMatch(query: string) {
    const anchors = [...new Set(matchWords(query))]
    // A condition or location can narrow the question without being its requested fact.
    const mainClause = matchWords(query.split(/\s+(?:when|if|after|on)\s+/i, 1)[0]!)
    const target = mainClause.length >= 2 ? mainClause : anchors
    const weights = anchors.map(word => 1 / Math.sqrt(candidates.filter(item => item.words.has(word)).length || 1))
    const purpose = /^why\b/i.test(query)
    const frequency = /^how often\b/i.test(query)
    return candidates.map((item) => {
      const matches = anchors.map(word => item.words.has(word))
      const title = matchWords(item.chunk.title)
      return {
        item, hits: matches.filter(Boolean).length,
        targetHits: target.filter(word => item.words.has(word)).length,
        explainsPurpose: purpose && /\b(?:helps? with|protects? against|allows?|so that|because)\b/i.test(item.text),
        statesFrequency: frequency && /\b(?:daily|weekly|monthly|once|twice|each (?:day|week|month)|every (?:day|week|month)|times? (?:a|per) (?:day|week|month))\b/i.test(item.text),
        weight: weights.reduce((sum, weight, index) => sum + (matches[index] ? weight : 0), 0),
        titleMatch: title.length >= 2 && title.every(word => anchors.includes(word)),
      }
    }).filter(item => item.hits > 0)
      .sort((a, b) => b.targetHits - a.targetHits || Number(b.statesFrequency) - Number(a.statesFrequency)
        || Number(b.explainsPurpose) - Number(a.explainsPurpose)
        || b.hits - a.hits || b.weight - a.weight || Number(b.titleMatch) - Number(a.titleMatch) || b.item.chunk.similarity - a.item.chunk.similarity)[0]
  }

  // Rank explicit subquestions independently so one strong match cannot crowd out another.
  const frequencyParts = /^how often\b/i.test(question) ? question.split(/\s+and\s+/i, 2) : []
  const [first, second] = frequencyParts.length === 2
    ? [frequencyParts[0], 'How often ' + frequencyParts[1]]
    : question.split(/\s+and\s+(?=(?:why|how|what|where|when|which|who)\b)/i, 2)
  const best = passage && frequencyParts.length !== 2
    ? candidates.find(item => item.chunk.chunk_id === passage.chunkId && item.text === passage.text)
    : bestMatch(first ?? question)?.item
  if (!best) return { status: 'abstained', claims: [], reason: 'insufficient_evidence' }

  const proposedCause = /^(?:can|could|does|do|will|would)\s+(.+?)\s+(?:cause|reduce|increase|prevent|produce)\b/i.exec(question)?.[1]
  if (proposedCause && !matchWords(proposedCause).every(word => best.words.has(word))) {
    return { status: 'abstained', claims: [], reason: 'insufficient_evidence' }
  }

  // Connect a named deficiency to its documented condition before selecting the direct effect.
  const deficiency = /^how does (?:low|reduced|insufficient|too little) (.+?) affect (.+?)\?/i.exec(question)
  if (deficiency) {
    const substance = matchWords(deficiency[1]!)
    const effects = matchWords(deficiency[2]!)
    const definition = candidates.find(item => /\b(?:too little|insufficient|reduced|low levels? of)\b/i.test(item.text)
      && substance.every(word => item.words.has(word)))
    const condition = definition ? matchWords(definition.chunk.title) : []
    const effect = candidates.find(item => item.chunk === definition?.chunk
      && condition.length > 0 && condition.every(word => item.words.has(word))
      && effects.length > 0 && effects.every(word => item.words.has(word))
      && /\b(?:can make|may make|can lead to|may lead to|can cause|may cause)\b/i.test(item.text))
    if (definition && effect) {
      return {
        status: 'answered', reason: null,
        claims: [definition, effect].map(item => ({ text: item.text, evidence: [{ chunkId: item.chunk.chunk_id, quote: item.text }] })),
      }
    }
  }

  const previous = candidates.find(item => item.chunk === best.chunk && item.index === best.index - 1)
  const next = candidates.find(item => item.chunk === best.chunk && item.index === best.index + 1)
  const qualification = /^(?:however,?\s+(?:this|that|these|those)|(?:this|that)\s+(?:only|does not|cannot|applies))\b/i
  const demonstrative = next && /^(?:these|those)\s+([\w-]+)/i.exec(next.text)?.[1]
  const continuation = next && (demonstrative
    ? matchWords(demonstrative).some(word => best.words.has(word))
    : /^(?:it|they)\s+(?:can\s+|helps?\s+)?(?:cover|block|prevent|remove|reduce|protect|restore|destroy|release|produce)\w*\b/i.test(next.text))
  const needsAntecedent = previous && /^(?:it|they)\b/i.test(best.text)
    && !matchWords(best.chunk.title).some(word => matchWords(question).includes(word))
  const complement = next && (qualification.test(next.text)
    || (!second && /^how\b/i.test(first ?? question) && continuation))
    ? next
    : undefined
  const selected = [needsAntecedent ? previous : undefined, best, complement, second ? bestMatch(second)?.item : undefined]
    .filter(item => item !== undefined)
    .filter((item, index, items) => items.findIndex(other => other.text === item.text) === index)
  return {
    status: 'answered', reason: null,
    claims: selected
      .map(item => ({ text: item.text, evidence: [{ chunkId: item.chunk.chunk_id, quote: item.text }] })),
  }
}

export function validatedAnswer(raw: unknown, retrieved: readonly KnowledgeChunk[], publicOnly: boolean): KnowledgeAnswer {
  const parsed = answerModel.safeParse(raw)
  if (!parsed.success || parsed.data.status !== 'answered' || parsed.data.reason !== null || !parsed.data.claims.length) return abstention
  const numbers = new Map<string, number>()
  const claims: KnowledgeAnswer['claims'] = []
  for (const claim of parsed.data.claims) {
    const citations: typeof claims[number]['citations'] = []
    let exactSentence = false
    for (const ref of claim.evidence) {
      const chunk = retrieved.find(chunk => chunk.chunk_id === ref.chunkId)
      if (!chunk || (publicOnly && chunk.audience !== 'public') || !chunk.content.includes(ref.quote)
        || !isGeneralQuestion(claim.text)) return abstention
      // A substring can drop a negation or qualifier. The claim itself must preserve the source sentence.
      if (ref.quote === claim.text && sentences(chunk.content).includes(ref.quote)) exactSentence = true
      const number = numbers.get(chunk.chunk_id) ?? numbers.size + 1
      numbers.set(chunk.chunk_id, number)
      citations.push({
        number, chunkId: chunk.chunk_id, sourceRevisionId: chunk.source_id, revision: chunk.source_revision,
        title: chunk.title, publisher: chunk.publisher, section: chunk.section,
        url: chunk.audience === 'public' && chunk.source_url?.startsWith('https://www.nidcr.nih.gov/health-info/') ? chunk.source_url : null,
        accessedAt: chunk.retrieved_at, quote: ref.quote,
      })
    }
    if (!exactSentence) return abstention
    claims.push({ text: claim.text, citations })
  }
  return { status: 'answered', claims }
}
