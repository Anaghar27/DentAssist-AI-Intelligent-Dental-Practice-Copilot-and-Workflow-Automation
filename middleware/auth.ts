// Route guard for staff pages. UX only: the server and RLS enforce authorization.
export default defineNuxtRouteMiddleware(async (to) => {
  const { profile, load } = useStaffProfile()
  if (profile.value) return

  const isDemo = useRuntimeConfig().public.demoEnabled
  const status = await load()
  if (status === 'ok') return
  if (isDemo) return navigateTo('/demo')
  if (status === 'forbidden') {
    return navigateTo({ path: '/login', query: { reason: 'no-access' } })
  }
  return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
})
