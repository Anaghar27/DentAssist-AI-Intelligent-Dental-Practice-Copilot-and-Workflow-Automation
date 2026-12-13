import { hasCapability } from '#shared/permissions'

export default defineNuxtRouteMiddleware(() => {
  const { profile } = useStaffProfile()
  if (!profile.value || !hasCapability(profile.value.role, 'audit:read')) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Audit access is required' }))
  }
})
