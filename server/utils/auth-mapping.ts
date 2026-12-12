import type { StaffProfile } from '../../shared/types/domain'
import { isStaffRole } from '../../shared/types/roles'

export interface ProfileRow {
  id: string
  full_name: string
  role: string
  is_active: boolean
}

/** Map a profiles row to the API shape; null when the stored role is not a known staff role. */
export function mapProfileRow(row: ProfileRow): StaffProfile | null {
  if (!isStaffRole(row.role)) return null
  return { id: row.id, fullName: row.full_name, role: row.role, isActive: row.is_active }
}
