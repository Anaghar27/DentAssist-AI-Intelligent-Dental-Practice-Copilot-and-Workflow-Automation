import { generationRequest } from '../../../shared/schemas/clinical'
import { generateClinicalNote } from '../../services/clinical-notes'
import { requireClinical } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  const result = await generateClinicalNote(event, staff, await clinicalBody(event, generationRequest))
  setResponseStatus(event, result.replay ? 200 : 201)
  return result.note
})
