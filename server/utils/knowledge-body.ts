import type { H3Event } from 'h3'
import { boundedBody } from './clinical-body'
import { badRequest } from './errors'

export async function readKnowledgeBody(event: H3Event, maximum: number): Promise<unknown> {
  const content = await boundedBody(event, maximum)
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content))
  }
  catch {
    throw badRequest()
  }
}
