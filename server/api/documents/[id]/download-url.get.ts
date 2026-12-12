import { downloadSource, requireClinical } from '../../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  return await downloadSource(event, staff, clinicalId(event))
})
