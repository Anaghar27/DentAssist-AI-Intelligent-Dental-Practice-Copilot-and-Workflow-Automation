export const STAFF_ROLES = ['dentist', 'assistant', 'admin_staff', 'practice_admin'] as const

export type StaffRole = (typeof STAFF_ROLES)[number]

export const ROLE_LABELS: Record<StaffRole, string> = {
  dentist: 'Dentist',
  assistant: 'Dental assistant',
  admin_staff: 'Administrative staff',
  practice_admin: 'Practice administrator',
}

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value)
}
