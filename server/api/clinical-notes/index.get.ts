import { noteQuery } from '../../../shared/schemas/clinical'
import { listClinicalNotes } from '../../services/clinical-notes'
import { requireClinical } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  return await listClinicalNotes(staff, noteQuery.parse(getQuery(event)))
})
