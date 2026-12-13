export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  if (!config.cspReportOnly || !getRequestHeader(event, 'accept')?.includes('text/html')
    || getRequestURL(event).pathname.startsWith('/api/')) return

  const connectSources = ['\'self\'']
  const authUrl = config.public.supabase.url
  if (authUrl) {
    const url = new URL(authUrl)
    if (url.protocol === 'https:' || url.protocol === 'http:') connectSources.push(url.origin)
  }
  const challenge = config.public.demoEnabled ? ' https://challenges.cloudflare.com' : ''
  setResponseHeader(event, 'content-security-policy-report-only', [
    'default-src \'self\'',
    'base-uri \'none\'',
    'object-src \'none\'',
    'frame-ancestors \'none\'',
    'form-action \'self\'',
    'img-src \'self\' data:',
    'font-src \'self\'',
    'style-src \'self\'',
    'script-src \'self\'' + challenge,
    challenge ? 'frame-src' + challenge : 'frame-src \'none\'',
    'connect-src ' + connectSources.join(' ') + challenge,
  ].join('; '))
})
