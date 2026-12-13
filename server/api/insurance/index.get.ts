import { insuranceQuery } from '../../../shared/schemas/insurance'
import { listInsurance, requireInsurance } from '../../services/insurance-records'

export default defineApiHandler(async (event) => {
  const staff = await requireInsurance(event)
  return await listInsurance(staff, insuranceQuery.parse(getQuery(event)))
})
