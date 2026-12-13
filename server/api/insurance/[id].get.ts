import { insuranceRecord, requireInsurance } from '../../services/insurance-records'

export default defineApiHandler(async (event) => {
  const staff = await requireInsurance(event)
  return await insuranceRecord(staff, clinicalId(event))
})
