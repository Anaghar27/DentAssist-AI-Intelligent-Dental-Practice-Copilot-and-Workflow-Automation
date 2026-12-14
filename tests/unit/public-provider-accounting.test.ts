import { afterEach, expect, it, vi } from 'vitest'
import { invokePublicOpenAI } from '../../server/providers/public-ai'

afterEach(() => vi.unstubAllGlobals())

it.each([
  [undefined, null, null],
  [{ input_tokens: 450, total_tokens: 450 }, null, null],
  [{ input_tokens: 450, output_tokens: 100, total_tokens: 549 }, null, null],
  [{ input_tokens: 450, output_tokens: 100, total_tokens: 550, output_tokens_details: { reasoning_tokens: 60 } }, 450, 100],
])('uses original provider counters for settlement (%j)', async (usage, inputTokens, outputTokens) => {
  const transport = vi.fn(async (_url, options) => {
    expect(JSON.parse(options.body)).toMatchObject({
      model: 'gpt-6-luna', store: false, service_tier: 'default', max_output_tokens: 5000, reasoning: { effort: 'none' },
    })
    expect(JSON.parse(options.body)).not.toHaveProperty('tools')
    return Response.json({
      id: 'resp_fixture', object: 'response', created_at: 1, model: 'gpt-6-luna', status: 'completed',
      output: [{ type: 'message', id: 'msg_fixture', status: 'completed', role: 'assistant',
        content: [{ type: 'output_text', text: '{"answer":"fixture"}', annotations: [] }] }],
      usage,
    })
  })
  vi.stubGlobal('fetch', transport)
  const result = await invokePublicOpenAI('fixture-key', 'accounting_fixture', {
    type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false,
  }, 'Fixed instruction', 'Fixed source')
  expect(result).toMatchObject({ raw: { answer: 'fixture' }, inputTokens, outputTokens })
  expect(transport).toHaveBeenCalledOnce()
})

it('rejects an oversized serialized source before reaching the network', async () => {
  const transport = vi.fn()
  vi.stubGlobal('fetch', transport)
  await expect(invokePublicOpenAI('fixture-key', 'accounting_fixture', { type: 'object' }, 'Fixed instruction', 'x'.repeat(17_000)))
    .rejects.toThrow()
  expect(transport).not.toHaveBeenCalled()
})
