// Role capability matrix (Milestone 1 spec, section 4).
// This mirrors, but does NOT replace, PostgreSQL RLS. RLS is the enforcement layer; this module
// drives UI affordances and fast server-side checks only.
import type { StaffRole } from './types/roles'

export type RecordCategory = 'clinical' | 'insurance'

export type Capability
  = | 'patients:read'
    | 'clinical:read'
    | 'insurance:read'
    | 'clinical:approve' // future (M3+), no M1 mutation exists
    | 'insurance:approve' // future (M4+), no M1 mutation exists
    | 'audit:read'
    | 'profile:read_own'

const MATRIX: Record<StaffRole, readonly Capability[]> = {
  dentist: ['patients:read', 'clinical:read', 'clinical:approve', 'profile:read_own'],
  assistant: ['patients:read', 'clinical:read', 'profile:read_own'],
  admin_staff: ['patients:read', 'insurance:read', 'insurance:approve', 'profile:read_own'],
  practice_admin: [
    'patients:read',
    'clinical:read',
    'insurance:read',
    'insurance:approve',
    'audit:read',
    'profile:read_own',
  ],
}

export function hasCapability(role: StaffRole, capability: Capability): boolean {
  return MATRIX[role].includes(capability)
}

export function canReadCategory(role: StaffRole, category: RecordCategory): boolean {
  return hasCapability(role, `${category}:read`)
}

export interface NavItem {
  label: string
  to: string | null // null => planned module, rendered as non-interactive
  milestone?: string
  capability: Capability
}

const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', to: '/dashboard', capability: 'profile:read_own' },
  { label: 'Patients', to: '/patients', capability: 'patients:read' },
  { label: 'Clinical documentation', to: null, milestone: 'Planned', capability: 'clinical:read' },
  { label: 'Insurance processing', to: null, milestone: 'Planned', capability: 'insurance:read' },
  { label: 'Audit log', to: null, milestone: 'Planned', capability: 'audit:read' },
]

export function navigationFor(role: StaffRole): NavItem[] {
  return NAV_ITEMS.filter(item => hasCapability(role, item.capability))
}
