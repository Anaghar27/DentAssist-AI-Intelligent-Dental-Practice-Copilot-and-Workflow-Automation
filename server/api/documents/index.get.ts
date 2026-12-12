import { documentQuery } from '../../../shared/schemas/clinical'
import { listDocuments, requireClinical } from '../../services/documents'

export default defineApiHandler(async (event) => {
  const staff = await requireClinical(event)
  return await listDocuments(staff, documentQuery.parse(getQuery(event)))
})
