import { clinicalNote } from '../../services/clinical-notes'
import { requireClinical } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  return await clinicalNote(staff, clinicalId(event))
})
