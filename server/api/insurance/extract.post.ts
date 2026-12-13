import { insuranceExtract } from '../../../shared/schemas/insurance'
import { extractInsurance, requireInsurance } from '../../services/insurance-records'

export default defineApiHandler(async (event) => {
  const staff = await requireInsurance(event)
  const result = await extractInsurance(event, staff, await clinicalBody(event, insuranceExtract))
  setResponseStatus(event, result.replay ? 200 : 201)
  return result.record
})
