import { ChatOpenAI } from '@langchain/openai'
import { z } from 'zod'
import type { ProposedDraft } from '../../shared/schemas/clinical'
import { CLINICAL_SYSTEM_PROMPT } from '../prompts/clinical'
import { clinicalTurns } from '../services/soap'
import { ApiError } from '../utils/errors'

export interface ProviderOutput {
  raw: unknown
  inputTokens: number | null
  outputTokens: number | null
}

export interface ClinicalProvider {
  name: 'mock' | 'openai'
  model: string
  extract: (text: string, signal: AbortSignal) => Promise<ProviderOutput>
}

// Keep the provider JSON Schema within OpenAI's structured-output subset.
// Runtime validation separately applies bounds and exact source grounding.
const nullable = z.string().nullable()
export const clinicalProviderShape = z.strictObject({
  subjective: z.strictObject({ chiefComplaint: nullable, duration: nullable }),
  objective: z.array(z.string()),
  assessment: nullable,
  plan: z.array(z.string()),
  missingInformation: z.array(z.string()),
  requiresReview: z.boolean(),
  sourceEvidence: z.array(z.strictObject({ field: z.string(), quote: z.string() })),
})

function tokenCount(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 2_147_483_648 ? value : null
}

export function createOpenAIProvider(apiKey: string, model: string): ClinicalProvider {
  if (!apiKey || !model || !/^[a-z\d][a-z\d.-]{0,99}$/i.test(model)) throw new ApiError('UNAVAILABLE')
  const schema = z.toJSONSchema(clinicalProviderShape)
  delete schema.$schema
  const assistant = new ChatOpenAI({
    apiKey, model, maxRetries: 0, maxTokens: 3500,
    configuration: { baseURL: 'https://api.openai.com/v1', maxRetries: 0 },
  }).withStructuredOutput(schema, {
    name: 'clinical_soap', method: 'jsonSchema', strict: true, includeRaw: true,
  })
  return {
    name: 'openai',
    model,
    async extract(text, signal) {
      const result = await assistant.invoke(
        [{ role: 'system', content: CLINICAL_SYSTEM_PROMPT }, { role: 'user', content: JSON.stringify({ transcript: text }) }],
        { signal },
      )
      const raw = result.raw
      const usage = 'usage_metadata' in raw
        ? raw.usage_metadata as { input_tokens?: unknown, output_tokens?: unknown } | undefined
        : undefined
      return { raw: result.parsed, inputTokens: tokenCount(usage?.input_tokens), outputTokens: tokenCount(usage?.output_tokens) }
    },
  }
}

export function createMockClinicalProvider(scenario = ''): ClinicalProvider {
  return {
    name: 'mock',
    model: 'synthetic-soap-v1',
    async extract(text, signal) {
      if (scenario === 'timeout') {
        return await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      }
      if (scenario === 'malformed') return { raw: { assessment: false }, inputTokens: null, outputTokens: null }
      if (scenario === 'failure') throw new Error('Synthetic provider failure')

      const turns = clinicalTurns(text)
      const sourceEvidence: ProposedDraft['sourceEvidence'] = []
      const missingInformation: string[] = []
      function collect(label: string, patient: boolean) {
        return turns.filter(turn => (turn.speaker === 'patient') === patient && turn.content.startsWith(label + ': '))
          .map(turn => turn.content.slice(label.length + 2).trim())
          .filter(value => value.length > 0 && value.length <= 600)
      }
      function single(label: string, field: string, patient: boolean) {
        const values = [...new Set(collect(label, patient))]
        if (values.length > 1) missingInformation.push(`Conflicting ${label.toLowerCase()} statements`)
        if (values.length !== 1) return null
        const quote = values[0]!
        sourceEvidence.push({ field, quote })
        return quote
      }
      function list(label: string, field: string) {
        const values = [...new Set(collect(label, false))].slice(0, 20)
        values.forEach((quote, index) => sourceEvidence.push({ field: `${field}.${index}`, quote }))
        return values
      }
      const raw: ProposedDraft = {
        subjective: { chiefComplaint: single('Chief complaint', 'subjective.chiefComplaint', true), duration: single('Duration', 'subjective.duration', true) },
        objective: list('Objective', 'objective'),
        assessment: single('Assessment', 'assessment', false),
        plan: list('Plan', 'plan'),
        sourceEvidence,
        missingInformation,
        requiresReview: true,
      }
      return { raw, inputTokens: null, outputTokens: null }
    },
  }
}
