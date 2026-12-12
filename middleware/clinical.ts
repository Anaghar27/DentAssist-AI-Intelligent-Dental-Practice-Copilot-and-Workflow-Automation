import { hasCapability } from '#shared/permissions'

export default defineNuxtRouteMiddleware(() => {
  const { profile } = useStaffProfile()
  if (!profile.value || !hasCapability(profile.value.role, 'clinical:read')) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Clinical access is required' }))
  }
})
