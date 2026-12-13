import { insuranceSource, requireInsurance } from '../../../services/insurance-records'

export default defineApiHandler(async (event) => {
  const staff = await requireInsurance(event)
  return await insuranceSource(event, staff, clinicalId(event))
})
