import type { H3Event } from 'h3'
import type { ZodType } from 'zod'
import { MAX_SOURCE_BYTES } from '../../shared/schemas/clinical'
import { ApiError } from './errors'

export async function boundedBody(event: H3Event, limit = MAX_SOURCE_BYTES) {
  const request = event.node.req
  if (Number(request.headers['content-length']) > limit) {
    request.resume()
    throw new ApiError('PAYLOAD_TOO_LARGE')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > limit) {
      request.resume()
      throw new ApiError('PAYLOAD_TOO_LARGE')
    }
    chunks.push(bytes)
  }
  return Buffer.concat(chunks, size)
}

export async function clinicalBody<T>(event: H3Event, schema: ZodType<T>) {
  const body = await boundedBody(event)
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
  }
  catch {
    throw new ApiError('INVALID_SOURCE')
  }
  const result = schema.safeParse(input)
  if (!result.success) throw new ApiError('INVALID_SOURCE')
  return result.data
}
