import { demoStorage } from '../../../providers/demo-fixtures'
import { storageFormat } from '../../../providers/storage'
import { privateVerifiedSource, visibleDocument } from '../../../services/documents'
import { requireStaff } from '../../../utils/auth'
import { ApiError, forbidden } from '../../../utils/errors'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    const staff = await requireStaff(event)
    if (!staff.profile.demo) throw forbidden()
    const row = await visibleDocument(staff, clinicalId(event), null)
    const source = await privateVerifiedSource(event, staff, row, demoStorage)
    const format = storageFormat(source.key)
    setResponseHeader(event, 'content-type', format.downloadMime)
    setResponseHeader(event, 'content-disposition', `attachment; filename="${format.filename}"`)
    return Buffer.from(await demoStorage.read(source.key, source.version))
  }
  catch (error) {
    return sendNoContent(event, error instanceof ApiError ? error.status : 500)
  }
})
