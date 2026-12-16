import type { H3Event } from 'h3'
import { z } from 'zod'
import { answerModel, type KnowledgeChunk, type Topic } from '../../shared/schemas/knowledge'
import { knowledgeTopics, liveDemoTopics } from '../../shared/knowledge/catalog'
import { answerWithOpenAI, embedWithOpenAI, KNOWLEDGE_SYSTEM_PROMPT } from '../providers/knowledge-ai'
import type { StaffContext } from '../utils/auth'
import { ApiError, badRequest, forbidden } from '../utils/errors'
import { consumeResourceQuota, matchPublicKnowledge, recordKnowledgeRun } from './clinical-writer'
import {
  abstention, EMBEDDING_MODEL, isGeneralQuestion, MOCK_SPACE, mockAnswer, mockEmbedding,
  OPENAI_SPACE, prepareKnowledgeEvidence, terms, TOP_K, validatedAnswer,
} from './knowledge-core'
import { publicInferenceEnabled, runPublicInference } from './public-inference'

export function knowledgeDatabaseError(code: string): never {
  if (code === '42501') throw forbidden()
  if (code === '22023') throw badRequest()
  if (code === 'P0002') throw new ApiError('NOT_FOUND')
  if (code === '55000' || code === '23505') throw new ApiError('CONFLICT')
  throw new ApiError('UNAVAILABLE')
}

const demoFacts: Record<Topic, { path: string, title: string, text: string, id: number }> = {
  'oral-hygiene': { path: 'oral-hygiene', title: 'Oral Hygiene', text: 'Brushing with fluoride toothpaste twice a day is a basic part of oral hygiene.', id: 1 },
  'dry-mouth': { path: 'dry-mouth', title: 'Dry Mouth', text: 'Dry mouth, also known as xerostomia, occurs when there is too little saliva to keep the mouth moist.', id: 2 },
  'dental-sealants': { path: 'dental-sealants', title: 'Dental Sealants', text: 'Dental sealants are thin coatings placed on the chewing surfaces of back teeth.', id: 3 },
  'fluoride': { path: 'fluoride', title: 'Fluoride & Dental Health', text: 'Fluoride is a mineral that helps prevent tooth decay.', id: 4 },
  'tooth-decay': { path: 'tooth-decay', title: 'Tooth Decay', text: 'Tooth decay begins when bacteria in dental plaque use sugars and starches to make acids.', id: 5 },
  'gum-disease': { path: 'gum-disease', title: 'Periodontal (Gum) Disease', text: 'Possible signs of gum disease include red, swollen or bleeding gums.', id: 6 },
  'diabetes': { path: 'diabetes', title: 'Diabetes and Oral Health', text: 'Diabetes is associated with a higher risk of gum disease.', id: 7 },
  'oral-cancer': { path: 'oral-cancer', title: 'Oral Cancer', text: 'Tobacco use and heavy alcohol use are risk factors for oral cancer.', id: 8 },
}

export function demoAnswer(topic: Topic) {
  const item = demoFacts[topic]
  const chunkId = 'e4e00000-0000-4000-8000-00000000000' + item.id
  return {
    status: 'answered' as const,
    claims: [{ text: item.text, citations: [{
      number: 1, chunkId, sourceRevisionId: chunkId, revision: 1,
      title: item.title, publisher: 'National Institute of Dental and Craniofacial Research',
      section: 'Curated demo excerpt', url: 'https://www.nidcr.nih.gov/health-info/' + item.path,
      accessedAt: '2026-12-12', quote: item.text,
    }] }],
  }
}

export async function answerQuestion(event: H3Event, staff: StaffContext, question: string, articleTopic?: Topic) {
  const actor = staff.profile.id
  const category = articleTopic ? 'education' : 'knowledge'
  await consumeResourceQuota(event, actor, category, articleTopic ? 'draft' : 'ask')
  if (!isGeneralQuestion(question) || !terms(question).length) return abstention
  const config = useRuntimeConfig(event)
  if (config.knowledgeProviderMode !== 'mock' && config.knowledgeProviderMode !== 'openai') throw new ApiError('UNAVAILABLE')
  const provider = config.knowledgeProviderMode
  const space = provider === 'mock' ? MOCK_SPACE : OPENAI_SPACE
  const timeout = Number(config.knowledgeDeadlineMs)
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 30000) throw new ApiError('UNAVAILABLE')
  if (provider === 'openai' && (config.inferenceDisabled || !config.openaiApiKey || !config.openaiKnowledgeModel
    || config.openaiEmbeddingModel !== EMBEDDING_MODEL)) {
    throw new ApiError('UNAVAILABLE', 'Knowledge inference is inactive.')
  }

  async function run<T>(
    task: 'knowledge_embedding' | 'knowledge_answer' | 'education_draft', model: string, invoke: () => T | Promise<T>,
  ) {
    if (provider === 'openai') await consumeResourceQuota(event, actor, category, 'openai_attempt')
    const started = Date.now()
    let succeeded = false
    try {
      const result = await invoke()
      succeeded = true
      return result
    }
    catch {
      if (Date.now() - started >= timeout) throw new ApiError('TIMEOUT')
      throw new ApiError('UNAVAILABLE', 'Knowledge inference could not complete.')
    }
    finally {
      await recordKnowledgeRun(event, actor, task, provider, model, Math.min(Date.now() - started, 60000), succeeded)
        .catch(() => console.error('[knowledge] telemetry unavailable'))
    }
  }

  const vector = await run('knowledge_embedding', provider === 'mock' ? MOCK_SPACE : EMBEDDING_MODEL, async () =>
    provider === 'mock' ? mockEmbedding(question) : (await embedWithOpenAI(config.openaiApiKey, [question], timeout))[0]!)
  const { data, error } = await staff.client.rpc('match_knowledge', {
    query_vector: JSON.stringify(vector), space, public_only: Boolean(articleTopic), result_limit: TOP_K,
  })
  if (error) knowledgeDatabaseError(error.code)
  const all = (data ?? []) as KnowledgeChunk[]
  const { chunks: eligible, passage } = prepareKnowledgeEvidence(question, all.filter(chunk => !articleTopic || chunk.source_key === articleTopic), space)
  if (!eligible.length) return abstention
  const raw = await run(articleTopic ? 'education_draft' : 'knowledge_answer',
    provider === 'mock' ? 'mock-extractive-v1' : config.openaiKnowledgeModel,
    async () => {
      if (provider === 'openai') return await answerWithOpenAI(config.openaiApiKey, config.openaiKnowledgeModel, question, eligible, timeout)
      if (config.knowledgeMockScenario === 'timeout') {
        await new Promise(resolve => setTimeout(resolve, timeout + 5))
        throw new Error('Mock provider deadline')
      }
      if (config.knowledgeMockScenario === 'failure') throw new Error('Mock provider unavailable')
      if (config.knowledgeMockScenario === 'malformed') return { status: 'answered' }
      return mockAnswer(question, eligible, passage)
    })
  return validatedAnswer(raw, eligible, Boolean(articleTopic))
}

export async function demoQuestion(event: H3Event, staff: StaffContext, topic: Topic, drafting = false) {
  if (!staff.profile.demo) throw forbidden()
  await consumeResourceQuota(event, staff.profile.id, drafting ? 'education' : 'knowledge', drafting ? 'draft' : 'ask')
  if (liveDemoTopics.some(item => item === topic) && publicInferenceEnabled(event, staff)) {
    const retrieved = await matchPublicKnowledge(event, staff.profile.id, topic).catch(() => [])
    const question = knowledgeTopics[topic].question
    const { chunks } = prepareKnowledgeEvidence(question,
      drafting ? retrieved.filter(chunk => chunk.source_key === topic) : retrieved, OPENAI_SPACE)
    if (chunks.length) {
      const schema = z.toJSONSchema(answerModel)
      delete schema.$schema
      const output = await runPublicInference(event, staff, { kind: drafting ? 'education' : 'knowledge', topic }, {
        name: 'grounded_dental_answer', schema, system: KNOWLEDGE_SYSTEM_PROMPT,
        content: JSON.stringify({ question, passages: chunks.map(chunk => ({ chunkId: chunk.chunk_id, content: chunk.content })) }),
      }, raw => validatedAnswer(answerModel.parse(raw), chunks, drafting))
      if (output && (!drafting || output.value.status === 'answered')) {
        return { ...output.value, provider: 'openai' as const }
      }
    }
  }
  return { ...demoAnswer(topic), provider: 'mock' as const }
}

export function makeArticle(topic: Topic, answer: Awaited<ReturnType<typeof answerQuestion>>) {
  const first = answer.claims[0]
  if (!first) throw new ApiError('UNAVAILABLE', 'The approved topic lacks sufficient public evidence.')
  return {
    title: knowledgeTopics[topic].title,
    summary: first.text,
    sections: answer.claims.map((claim, index) => ({
      heading: index === 0 ? 'Overview' : 'More about this topic',
      paragraphs: [claim.text],
      citationRefs: claim.citations.map(citation => ({ chunkId: citation.chunkId, quote: citation.quote })),
    })),
  }
}
