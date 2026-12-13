import { pendingQuery } from '../../../shared/schemas/review'
import { workflowOverview } from '../../services/workflow-overview'
import { requireStaff } from '../../utils/auth'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  return await workflowOverview(staff, pendingQuery.parse(getQuery(event)), true)
})
