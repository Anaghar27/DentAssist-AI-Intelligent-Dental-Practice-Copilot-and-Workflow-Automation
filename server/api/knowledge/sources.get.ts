import { pagination } from '../../../shared/schemas/knowledge'
import { knowledgeDatabaseError } from '../../services/knowledge'
import { requireStaff } from '../../utils/auth'
import { defineApiHandler, forbidden } from '../../utils/errors'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  if (staff.profile.demo) throw forbidden()
  const { offset } = pagination.parse(getQuery(event))
  const { data, error } = await staff.client.rpc('list_knowledge_sources', { page_offset: offset })
  if (error) knowledgeDatabaseError(error.code)
  return data
})
