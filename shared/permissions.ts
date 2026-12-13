// Role capability matrix (Milestone 1 spec, section 4).
// This mirrors, but does NOT replace, PostgreSQL RLS. RLS is the enforcement layer; this module
// drives UI affordances and fast server-side checks only.
import type { StaffRole } from './types/roles'

export type RecordCategory = 'clinical' | 'insurance'

export type Capability
  = | 'patients:read'
    | 'clinical:read'
    | 'insurance:read'
    | 'clinical:approve'
    | 'insurance:approve'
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

export function canReviewCategory(role: StaffRole, category: RecordCategory): boolean {
  return hasCapability(role, `${category}:approve`)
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
  { label: 'Clinical documentation', to: '/clinical-notes', capability: 'clinical:read' },
  { label: 'Insurance processing', to: '/insurance', capability: 'insurance:read' },
  { label: 'Reviews', to: '/reviews', capability: 'profile:read_own' },
  { label: 'Workflows', to: '/workflows', capability: 'profile:read_own' },
  { label: 'Dental knowledge', to: '/knowledge', capability: 'profile:read_own' },
  { label: 'Education drafts', to: '/editorial', capability: 'profile:read_own' },
  { label: 'Audit log', to: '/audit', capability: 'audit:read' },
]

export function navigationFor(role: StaffRole): NavItem[] {
  return NAV_ITEMS.filter(item => hasCapability(role, item.capability))
}
