import { hasCapability } from '../../../shared/permissions'
import { uploadRequest } from '../../../shared/schemas/clinical'
import { reserveUpload } from '../../services/documents'
import { requireStaff } from '../../utils/auth'
import { forbidden } from '../../utils/errors'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  const input = await clinicalBody(event, uploadRequest).catch((error: unknown) => {
    // Preserve the M2 denial for malformed requests from a nonclinical role.
    if (!hasCapability(staff.profile.role, 'clinical:read')) throw forbidden()
    throw error
  })
  const result = await reserveUpload(event, staff, input)
  setResponseStatus(event, 201)
  return result
})
