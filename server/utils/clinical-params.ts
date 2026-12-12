import type { H3Event } from 'h3'
import { uuidParamSchema } from '../../shared/schemas/params'
import { badRequest } from './errors'

export function clinicalId(event: H3Event) {
  if (Object.keys(getQuery(event)).length > 0) throw badRequest('This route accepts a resource ID only.')
  return uuidParamSchema.parse({ id: getRouterParam(event, 'id') }).id
}
