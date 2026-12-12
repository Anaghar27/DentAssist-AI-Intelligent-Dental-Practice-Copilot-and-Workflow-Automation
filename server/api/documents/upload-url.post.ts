import { uploadRequest } from '../../../shared/schemas/clinical'
import { requireClinical, reserveUpload } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  const result = await reserveUpload(event, staff, await clinicalBody(event, uploadRequest))
  setResponseStatus(event, 201)
  return result
})
