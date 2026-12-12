import { documentSummary, requireClinical, visibleDocument } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  return documentSummary(await visibleDocument(staff, clinicalId(event)))
})
