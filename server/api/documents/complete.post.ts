import { completeRequest } from '../../../shared/schemas/clinical'
import { completeDocument, requireClinical } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  const { documentId } = await clinicalBody(event, completeRequest)
  return await completeDocument(event, staff, documentId)
})
