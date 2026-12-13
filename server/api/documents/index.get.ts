import { documentQuery } from '../../../shared/schemas/clinical'
import { documentCapability, listDocuments } from '../../services/documents'

import { requireStaff } from '../../utils/auth'
import { requireCapability } from '../../utils/permissions'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  const query = documentQuery.parse(getQuery(event))
  requireCapability(staff.profile, documentCapability(query.documentType))
  return await listDocuments(staff, query)
})
