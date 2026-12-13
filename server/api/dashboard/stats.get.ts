import { scopedDashboard } from '../../services/workflow-overview'
import { requireStaff } from '../../utils/auth'

export default defineApiHandler(async event => scopedDashboard(await requireStaff(event)))
