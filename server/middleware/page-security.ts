import { setPageCsp } from '../utils/csp'

export default defineEventHandler((event) => {
  if (!import.meta.dev && !getRequestURL(event).pathname.startsWith('/api/')
    && getRequestHeader(event, 'accept')?.includes('text/html')) setPageCsp(event)
})
