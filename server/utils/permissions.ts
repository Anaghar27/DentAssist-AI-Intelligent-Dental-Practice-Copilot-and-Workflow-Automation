import type { Capability } from '../../shared/permissions'
import { hasCapability } from '../../shared/permissions'
import type { StaffProfile } from '../../shared/types/domain'
import { forbidden } from './errors'

/** Fast, explicit server-side check. RLS remains the authoritative enforcement layer. */
export function requireCapability(profile: StaffProfile, capability: Capability): void {
  if (!hasCapability(profile.role, capability)) {
    throw forbidden()
  }
}
