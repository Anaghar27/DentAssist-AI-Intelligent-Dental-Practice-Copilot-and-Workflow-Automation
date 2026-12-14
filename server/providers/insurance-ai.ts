import { ChatOpenAI } from '@langchain/openai'
import { z } from 'zod'
import { insuranceProposal } from '../../shared/schemas/insurance'
import { INSURANCE_SYSTEM_PROMPT } from '../prompts/insurance'
import { mockInsuranceProposal } from '../services/insurance-grounding'
import type { PdfPage } from '../services/insurance-pdf'
import { ApiError } from '../utils/errors'

interface InsuranceOutput {
  raw: unknown
  actualModel?: string
  inputTokens: number | null
  outputTokens: number | null
}

interface InsuranceProvider {
  name: 'mock' | 'openai'
  model: string
  extract: (pages: PdfPage[], signal: AbortSignal) => Promise<InsuranceOutput>
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647 ? value : null
}

export function insuranceProviderSchema() {
  const schema = z.toJSONSchema(insuranceProposal, {
    override: ({ jsonSchema }) => {
      delete jsonSchema.pattern
    },
  })
  delete schema.$schema
  return schema
}

export function createOpenAIInsuranceProvider(apiKey: string, model: string): InsuranceProvider {
  if (!apiKey || !/^[a-z\d][a-z\d.-]{0,99}$/i.test(model)) {
    throw new ApiError('UNAVAILABLE', 'An OpenAI API key and a configured insurance or clinical model are required.')
  }
  // The provider checks the shape. Zod and the source grounder enforce domain constraints locally.
  const schema = insuranceProviderSchema()
  const assistant = new ChatOpenAI({
    apiKey, model, maxRetries: 0, maxTokens: 5000, useResponsesApi: true, streaming: false,
    modelKwargs: { store: false },
    configuration: { baseURL: 'https://api.openai.com/v1', maxRetries: 0 },
  }).withStructuredOutput(schema, { name: 'insurance_extraction', method: 'jsonSchema', strict: true, includeRaw: true })
  return {
    name: 'openai', model,
    async extract(pages, signal) {
      const result = await assistant.invoke(
        [{ role: 'system', content: INSURANCE_SYSTEM_PROMPT }, { role: 'user', content: JSON.stringify({ pages: pages.map(({ page, text }) => ({ page, text })) }) }],
        { signal },
      )
      const { model: actualModel, status } = result.raw.response_metadata as { model?: unknown, status?: string }
      if (typeof actualModel !== 'string' || (actualModel !== model
        && !(actualModel.startsWith(model + '-') && /^-\d{4}-\d{2}-\d{2}$/.test(actualModel.slice(model.length))))) {
        throw new ApiError('PROVIDER_FAILURE', 'OpenAI did not identify the requested model.')
      }
      if (status !== 'completed') throw new ApiError('PROVIDER_FAILURE', 'OpenAI returned an incomplete extraction.')
      const usage = 'usage_metadata' in result.raw
        ? result.raw.usage_metadata as { input_tokens?: unknown, output_tokens?: unknown } | undefined
        : undefined
      return {
        raw: result.parsed, actualModel,
        inputTokens: count(usage?.input_tokens),
        outputTokens: count(usage?.output_tokens),
      }
    },
  }
}

export function createMockInsuranceProvider(scenario = ''): InsuranceProvider {
  if (!['', 'timeout', 'malformed', 'failure', 'transient'].includes(scenario)) throw new ApiError('UNAVAILABLE')
  let attempts = 0
  const model = 'synthetic-insurance-v1'
  return {
    name: 'mock', model,
    async extract(pages, signal) {
      attempts++
      if (scenario === 'timeout') {
        return await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      }
      if (scenario === 'failure') throw new Error('Synthetic provider failure')
      if (scenario === 'transient' && attempts === 1) throw Object.assign(new Error('Synthetic transient failure'), { status: 503 })
      return {
        raw: scenario === 'malformed' ? { values: { memberId: 123 } } : mockInsuranceProposal(pages),
        actualModel: model, inputTokens: null, outputTokens: null,
      }
    },
  }
}
