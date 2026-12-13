import { hasCapability } from '#shared/permissions'

export default defineNuxtRouteMiddleware(() => {
  const { profile } = useStaffProfile()
  if (!profile.value || !hasCapability(profile.value.role, 'insurance:read')) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Insurance access is required' }))
  }
})
