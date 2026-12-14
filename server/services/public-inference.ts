import type { H3Event } from 'h3'
import type { JSONSchema } from '@langchain/core/utils/json_schema'
import { publicInferenceMaxInputTokens, publicInferenceMaxOutputTokens } from '../../shared/public-inference'
import { invokePublicOpenAI } from '../providers/public-ai'
import type { StaffContext } from '../utils/auth'
import { admitPublicInference, completePublicInference } from './clinical-writer'
import type { Topic } from '../../shared/schemas/knowledge'

export function publicInferenceEnabled(event: H3Event, staff: StaffContext) {
  const config = useRuntimeConfig(event)
  return Boolean(staff.profile.demo && config.public.demoEnabled && config.demoLiveInference === true && config.demoOpenaiApiKey)
}

type PublicOperation
  = | { kind: 'clinical' | 'insurance', workflow: string }
    | { kind: 'knowledge' | 'education', topic: Topic }

export async function runPublicInference<T>(
  event: H3Event, staff: StaffContext, operation: PublicOperation,
  prompt: { name: string, schema: JSONSchema, system: string, content: string },
  validate: (value: unknown) => T,
) {
  if (!publicInferenceEnabled(event, staff)) return
  const actor = staff.profile.id
  try {
    const admission = await admitPublicInference(event, actor, operation.kind,
      'workflow' in operation ? operation.workflow : null, 'topic' in operation ? operation.topic : null)
    if ('topic' in operation && admission.result) {
      return { value: validate(admission.result), inputTokens: null, outputTokens: null }
    }
    if (!admission.id) return
    const { raw, inputTokens, outputTokens } = await invokePublicOpenAI(
      useRuntimeConfig(event).demoOpenaiApiKey, prompt.name, prompt.schema, prompt.system, prompt.content,
    )
    const withinLimits = inputTokens !== null && outputTokens !== null
      && inputTokens <= publicInferenceMaxInputTokens && outputTokens <= publicInferenceMaxOutputTokens
    let value: T | undefined
    try {
      if (withinLimits) value = validate(raw)
    }
    finally {
      const accepted = await completePublicInference(event, actor, admission.id, inputTokens, outputTokens, value !== undefined,
        'topic' in operation && value !== undefined ? raw : null)
      if (!accepted) value = undefined
    }
    if (value === undefined) return
    return { value, inputTokens, outputTokens }
  }
  catch {
    // A missing terminal response leaves the entire reservation charged.
    return undefined
  }
}
