import { completeRequest } from '../../../shared/schemas/clinical'
import { completeDocument } from '../../services/documents'

import { requireStaff } from '../../utils/auth'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  const { documentId } = await clinicalBody(event, completeRequest)
  return await completeDocument(event, staff, documentId)
})
