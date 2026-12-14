// Preloaded only in the disposable production-format server. Never contacts OpenAI.
const fetchOriginal = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (url.hostname !== 'api.openai.com') return fetchOriginal(input, options)
  const request = new Request(input, options)
  const body = await request.json()
  const schema = body.text?.format?.name
  const fixture = JSON.stringify(body.input)
  if (request.headers.get('authorization') !== 'Bearer private-test-key-sentinel'
    || url.pathname !== '/v1/responses' || body.model !== 'gpt-6-luna'
    || body.store !== false || body.max_output_tokens !== 5000 || body.tools?.length) {
    throw new Error('Unexpected public provider request')
  }
  let result
  if (schema === 'clinical_soap' && fixture.includes('Tooth 14')) {
    result = {
      subjective: { chiefComplaint: null, duration: null }, objective: [], assessment: null, plan: [],
      missingInformation: ['More information requires human review.'], requiresReview: true, sourceEvidence: [],
    }
  }
  else if (schema === 'insurance_extraction' && fixture.includes('Cedar Harbor PPO')) {
    const tier = {
      annualMaximumCents: null, individualDeductibleCents: null, familyDeductibleCents: null,
      preventivePct: null, basicPct: null, majorPct: null, orthodonticPct: null,
    }
    result = { values: {
      provider: null, planName: null, memberName: null, memberId: null, groupNumber: null,
      planType: null, otherPlanTypeLabel: null, effectiveDate: null, benefitPeriod: { start: null, end: null },
      currency: null, inNetwork: tier, outOfNetwork: tier, waitingPeriod: null, frequencyLimits: null, exclusions: null,
    }, citations: [] }
  }
  else if (schema === 'grounded_dental_answer' && fixture.includes('How often should people brush')) {
    const passage = JSON.parse(body.input.find(item => item.role === 'user').content).passages[0]
    const quote = 'Brushing with fluoride toothpaste twice a day is a basic part of oral hygiene.'
    result = { status: 'answered', reason: null, claims: [{ text: quote, evidence: [{ chunkId: passage.chunkId, quote }] }] }
  }
  else if (schema === 'grounded_dental_answer' && fixture.includes('How does fluoride')) {
    throw Object.assign(new Error('Simulated provider timeout'), { name: 'AbortError' })
  }
  else return Response.json({ error: { message: 'Simulated outage' } }, { status: 503 })
  return Response.json({
    id: 'resp_fixture', object: 'response', created_at: 1, model: 'gpt-6-luna', status: 'completed',
    output: [{ type: 'message', id: 'msg_fixture', status: 'completed', role: 'assistant',
      content: [{ type: 'output_text', text: JSON.stringify(result), annotations: [] }] }],
    usage: { input_tokens: 450, input_tokens_details: { cached_tokens: 0 },
      output_tokens: 100, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 550 },
  })
}
