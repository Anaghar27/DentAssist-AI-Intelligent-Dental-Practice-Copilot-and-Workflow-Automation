import { documentSummary, visibleDocument } from '../../services/documents'

import { requireStaff } from '../../utils/auth'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  return documentSummary(await visibleDocument(staff, clinicalId(event), null))
})
