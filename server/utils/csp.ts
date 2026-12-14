import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'

function origin(value: string | undefined) {
  try {
    const url = new URL(value ?? '')
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      return url.origin
    }
  }
  catch {
    // Invalid URLs contribute no policy sources.
  }
}

export function inlineHashes(slots: string[], tag: 'script' | 'style') {
  const tags = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi')
  const hashes = new Set<string>()
  for (const slot of slots) {
    for (const [, attributes, content] of slot.matchAll(tags)) {
      if (content && !/\bsrc\s*=/i.test(attributes ?? '')) {
        hashes.add(`'sha256-${createHash('sha256').update(content).digest('base64')}'`)
      }
    }
  }
  return [...hashes]
}

export function setPageCsp(event: H3Event, scripts: string[] = [], styles: string[] = []) {
  const config = useRuntimeConfig(event)
  const challenge = config.public.demoEnabled ? ['https://challenges.cloudflare.com'] : []
  const connect = [origin(config.public.supabase.url), ...challenge].filter(Boolean)
  if (!config.public.demoEnabled && config.storageProviderMode === 's3'
    && /^[a-z0-9-]{3,63}$/.test(config.awsS3Bucket) && /^[a-z]{2}-[a-z]+-\d+$/.test(config.awsRegion)) {
    connect.push(`https://${config.awsS3Bucket}.s3.${config.awsRegion}.amazonaws.com`)
  }
  setResponseHeader(event, config.cspReportOnly ? 'content-security-policy-report-only' : 'content-security-policy', [
    'default-src \'self\'',
    'base-uri \'none\'',
    'object-src \'none\'',
    'frame-ancestors \'none\'',
    'form-action \'self\'',
    'img-src \'self\' data:',
    'font-src \'self\'',
    ['style-src \'self\'', ...styles].join(' '),
    'style-src-attr \'none\'',
    ['script-src \'self\'', ...scripts, ...challenge].join(' '),
    'script-src-attr \'none\'',
    ['frame-src', ...(challenge.length ? challenge : ['\'none\''])].join(' '),
    ['connect-src \'self\'', ...connect].join(' '),
  ].join('; '))
  setResponseHeader(event, 'permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  if (process.env.VERCEL === '1') setResponseHeader(event, 'strict-transport-security', 'max-age=31536000')
}
