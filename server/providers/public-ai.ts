import { ChatOpenAI } from '@langchain/openai'
import type { JSONSchema } from '@langchain/core/utils/json_schema'
import { publicInferenceMaxOutputTokens, publicInferenceMaxPayloadBytes, publicInferenceModel, publicInferenceTimeoutMs } from '../../shared/public-inference'

export async function invokePublicOpenAI(apiKey: string, name: string, schema: JSONSchema, system: string, content: string) {
  // Inspect the serialized request and original usage. LangChain normalizes
  // missing response counters to zero, which cannot be used for settlement.
  let billedUsage: { inputTokens: number, outputTokens: number } | undefined
  const providerFetch: typeof fetch = async (input, init) => {
    if (typeof init?.body !== 'string' || Buffer.byteLength(init.body) > publicInferenceMaxPayloadBytes) {
      throw new Error('Public inference input exceeds its approved size')
    }
    const response = await globalThis.fetch(input, init)
    if (response.ok) {
      const body = await response.clone().json() as { usage?: { input_tokens?: unknown, output_tokens?: unknown, total_tokens?: unknown } }
      const { input_tokens, output_tokens, total_tokens } = body.usage ?? {}
      if (validCount(input_tokens) && input_tokens > 0 && validCount(output_tokens)
        && validCount(total_tokens) && total_tokens === input_tokens + output_tokens) {
        billedUsage = { inputTokens: input_tokens, outputTokens: output_tokens }
      }
    }
    return response
  }
  const client = new ChatOpenAI({
    apiKey, model: publicInferenceModel, maxTokens: publicInferenceMaxOutputTokens,
    useResponsesApi: true, streaming: false, maxRetries: 0, timeout: publicInferenceTimeoutMs,
    reasoning: { effort: 'none' }, modelKwargs: { store: false, service_tier: 'default' },
    configuration: { baseURL: 'https://api.openai.com/v1', maxRetries: 0, fetch: providerFetch },
  })
  const signal = AbortSignal.timeout(publicInferenceTimeoutMs)
  const response = await client.withStructuredOutput(schema, {
    name, method: 'jsonSchema', strict: true, includeRaw: true,
  }).invoke([{ role: 'system', content: system }, { role: 'user', content }], { signal })
  const { model, status } = response.raw.response_metadata as { model?: unknown, status?: unknown }
  if (model !== publicInferenceModel || status !== 'completed') throw new Error('Public inference response is incomplete')
  return { raw: response.parsed, inputTokens: billedUsage?.inputTokens ?? null, outputTokens: billedUsage?.outputTokens ?? null }
}

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647
}
