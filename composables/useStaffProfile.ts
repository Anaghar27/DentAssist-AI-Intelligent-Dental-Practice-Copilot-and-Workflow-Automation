import type { ApiResponse } from '#shared/types/api'
import type { StaffProfile } from '#shared/types/domain'

export type ProfileLoadStatus = 'idle' | 'ok' | 'unauthenticated' | 'forbidden' | 'error'

/**
 * The signed-in staff member's ACTIVE profile, as verified by the server (/api/auth/me).
 * This is the source of truth for UI role-awareness. Authorization is still enforced by the
 * server and PostgreSQL RLS.
 */
export function useStaffProfile() {
  const profile = useState<StaffProfile | null>('staff-profile', () => null)
  const status = useState<ProfileLoadStatus>('staff-profile-status', () => 'idle')
  const requestHeaders = useRequestHeaders(['cookie'])

  async function load(): Promise<ProfileLoadStatus> {
    try {
      const response = await $fetch<ApiResponse<StaffProfile>>('/api/auth/me', {
        headers: requestHeaders,
        ignoreResponseError: true,
      })
      if (response.success) {
        profile.value = response.data
        status.value = 'ok'
      }
      else {
        profile.value = null
        status.value
          = response.error.code === 'UNAUTHENTICATED'
            ? 'unauthenticated'
            : response.error.code === 'FORBIDDEN'
              ? 'forbidden'
              : 'error'
      }
    }
    catch {
      profile.value = null
      status.value = 'error'
    }
    return status.value
  }

  function clear() {
    profile.value = null
    status.value = 'idle'
  }

  return { profile, status, load, clear }
}
