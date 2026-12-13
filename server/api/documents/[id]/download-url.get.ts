import { downloadSource } from '../../../services/documents'

import { requireStaff } from '../../../utils/auth'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  return await downloadSource(event, staff, clinicalId(event))
})
