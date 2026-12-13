import { getRequestWebStream, type H3Event } from 'h3'
import { ApiError, badRequest } from './errors'

export async function readKnowledgeBody(event: H3Event, maximum: number): Promise<unknown> {
  const reader = getRequestWebStream(event)?.getReader()
  if (!reader) throw badRequest()
  let size = 0
  const chunks: Uint8Array[] = []
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maximum) {
        await reader.cancel().catch(() => {})
        throw new ApiError('PAYLOAD_TOO_LARGE')
      }
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  }
  catch (error) {
    if (error instanceof ApiError) throw error
    throw badRequest()
  }
  finally {
    reader.releaseLock()
  }
}
