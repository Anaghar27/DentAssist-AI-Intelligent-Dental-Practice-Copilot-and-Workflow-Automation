import { storageFormat } from '../../providers/storage'
import { mockStorage } from '../../providers/mock-storage'
import { boundedBody } from '../../utils/clinical-body'
import { ApiError, notFound } from '../../utils/errors'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    if (useRuntimeConfig(event).storageProviderMode !== 'mock') throw notFound()
    const ticket = mockStorage.authorize(getRouterParam(event, 'token') ?? '', getMethod(event))
    const format = storageFormat(ticket.key)
    if (ticket.method === 'PUT') {
      mockStorage.upload(ticket, getRequestHeaders(event), await boundedBody(event, ticket.sizeBytes ?? format.limit))
      return sendNoContent(event, 200)
    }
    setResponseHeader(event, 'content-type', format.downloadMime)
    setResponseHeader(event, 'content-disposition', `attachment; filename="${format.filename}"`)
    return Buffer.from(mockStorage.download(ticket))
  }
  catch (error) {
    return sendNoContent(event, error instanceof ApiError ? error.status : 500)
  }
})
