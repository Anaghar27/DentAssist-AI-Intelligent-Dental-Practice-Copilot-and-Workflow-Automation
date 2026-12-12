import type { StaffProfile } from '../../../shared/types/domain'

export default defineApiHandler(async (event): Promise<StaffProfile> => {
  const { profile } = await requireStaff(event)
  return profile
})
