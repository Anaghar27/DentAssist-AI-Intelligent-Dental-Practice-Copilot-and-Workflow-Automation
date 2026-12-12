import { mockStorage } from '../../providers/mock-storage'
import { boundedBody } from '../../utils/clinical-body'
import { ApiError, notFound } from '../../utils/errors'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    if (useRuntimeConfig(event).storageProviderMode !== 'mock') throw notFound()
    const ticket = mockStorage.authorize(getRouterParam(event, 'token') ?? '', getMethod(event))
    if (ticket.method === 'PUT') {
      mockStorage.upload(ticket, getRequestHeaders(event), await boundedBody(event))
      return sendNoContent(event, 200)
    }
    setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
    setResponseHeader(event, 'content-disposition', 'attachment; filename="transcript.txt"')
    return Buffer.from(mockStorage.download(ticket))
  }
  catch (error) {
    return sendNoContent(event, error instanceof ApiError ? error.status : 500)
  }
})
