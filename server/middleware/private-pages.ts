// Authenticated SSR HTML and payload responses can include records and refreshed cookies.
const privatePage = /^\/(?:login|demo|dashboard|patients|clinical-notes|insurance|reviews|workflows|audit)(?:\/|$)/

export default defineEventHandler((event) => {
  if (privatePage.test(getRequestURL(event).pathname)) {
    setResponseHeader(event, 'cache-control', 'private, no-store')
  }
})
