import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const signedHeaders = ['content-type', 'if-none-match', 'x-amz-checksum-sha256', 'x-amz-server-side-encryption']

function configuration(env) {
  function required(name) {
    if (!env[name]) throw new Error(`Missing staging setting ${name}`)
    return env[name]
  }
  function httpsOrigin(name) {
    const value = required(name)
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.origin !== value) throw new Error(`Invalid staging origin for ${name}`)
    return url.origin
  }
  const staffOrigin = httpsOrigin('DENTASSIST_STAGING_STAFF_ORIGIN')
  const demoOrigin = httpsOrigin('DENTASSIST_STAGING_DEMO_ORIGIN')
  const authOrigin = httpsOrigin('DENTASSIST_STAGING_DEMO_SUPABASE_ORIGIN')
  if (new Set([staffOrigin, demoOrigin, authOrigin]).size !== 3) throw new Error('Use separate staff, demo and demo Auth origins.')
  const bucket = required('DENTASSIST_STAGING_BUCKET')
  const region = required('DENTASSIST_STAGING_AWS_REGION')
  const patientId = required('DENTASSIST_STAGING_SYNTHETIC_PATIENT_ID')
  if (!/^[a-z0-9-]{3,63}$/.test(bucket) || !/^[a-z0-9-]+$/.test(region) || !/^[0-9a-f-]{36}$/i.test(patientId)) {
    throw new Error('Invalid staging bucket, region or synthetic patient ID.')
  }
  const publishableKey = required('DENTASSIST_STAGING_DEMO_SUPABASE_PUBLISHABLE_KEY')
  if (!publishableKey.startsWith('sb_publishable_')) throw new Error('Use a staging Supabase publishable key.')
  return {
    staffOrigin, demoOrigin, authOrigin, storageHost: `${bucket}.s3.${region}.amazonaws.com`, patientId,
    cookie: required('DENTASSIST_STAGING_STAFF_COOKIE'),
    publishableKey,
    bypass: env.DENTASSIST_STAGING_VERCEL_PROTECTION_BYPASS,
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function capability(value, storageHost) {
  let url
  try {
    url = new URL(value)
  }
  catch {
    throw new Error('Invalid signed storage response.')
  }
  assert(url.protocol === 'https:' && url.host === storageHost && !url.username && !url.password,
    'Storage capability points outside the approved staging bucket.')
  assert(url.searchParams.has('X-Amz-Security-Token') && url.searchParams.has('X-Amz-Signature'),
    'Storage capability lacks a temporary credential signature.')
  return url
}

export async function smokeHostedStaging(env, request = fetch, document = 'text') {
  const config = configuration(env)
  assert(document === 'text' || document === 'pdf', 'Choose an approved fixture category.')
  const pdf = document === 'pdf'
  const fixture = await readFile(new URL(pdf ? '../data/demo/cedar-harbor-benefits.pdf' : '../data/synthetic-transcripts/clinical-001.txt', import.meta.url))
  const checksum = createHash('sha256').update(fixture).digest('hex')
  function send(url, options = {}) {
    return request(url, { redirect: 'error', ...options, signal: AbortSignal.timeout(12_000) })
  }
  const anonymous = await send(`${config.authOrigin}/auth/v1/signup`, {
    method: 'POST', headers: { 'apikey': config.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({ data: {}, gotrue_meta_security: {} }),
  })
  const denied = await anonymous.json()
  assert(anonymous.status === 400 && denied.code === 'captcha_failed',
    'Hosted Auth did not explicitly reject anonymous signup without CAPTCHA.')
  console.log('PASS: hosted anonymous signup rejects missing CAPTCHA.')
  const demo = await send(config.demoOrigin + '/demo', {
    headers: config.bypass ? { 'x-vercel-protection-bypass': config.bypass } : {},
  })
  assert(demo.ok && /\bprivate\b.*\bno-store\b/.test(demo.headers.get('cache-control') ?? ''),
    'The hosted demo page is unavailable or does not send private no-store.')
  assert((await demo.text()).includes('Open demo'), 'Hosted demo enrollment is not enabled.')

  const staffHeaders = {
    'cookie': config.cookie,
    'origin': config.staffOrigin,
    'content-type': 'application/json',
    ...(config.bypass ? { 'x-vercel-protection-bypass': config.bypass } : {}),
  }
  async function staffApi(route, body) {
    const response = await send(config.staffOrigin + route, {
      method: body ? 'POST' : 'GET', headers: staffHeaders, body: body ? JSON.stringify(body) : undefined,
    })
    const result = await response.json()
    assert(response.ok && result.success, `Staging application check failed for ${route.split('/').slice(0, 3).join('/')} (HTTP ${response.status}).`)
    return result.data
  }

  const patient = await staffApi(`/api/patients/${config.patientId}`)
  assert(patient.isSynthetic === true && /^DEMO-P\d{3}$/.test(patient.patientCode), 'Approved staging patient is not a synthetic fixture.')
  const reservation = await staffApi('/api/documents/upload-url', {
    patientId: config.patientId, documentType: pdf ? 'insurance_pdf' : 'clinical_transcript',
    filename: pdf ? 'cedar-harbor-benefits.pdf' : 'staging-smoke.txt', mimeType: pdf ? 'application/pdf' : 'text/plain', sizeBytes: fixture.byteLength, checksum,
  })
  const upload = capability(reservation.uploadUrl, config.storageHost)
  const headers = reservation.requiredHeaders
  assert(headers && Object.keys(headers).length === signedHeaders.length && signedHeaders.every(header => typeof headers[header] === 'string'),
    'Staging upload returned unexpected signed headers.')
  const signed = upload.searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? []
  assert(headers['if-none-match'] === '*' && ['content-length', ...signedHeaders].every(header => signed.includes(header)),
    'Staging upload capability must bind the exact length and reject a second write.')
  const preflight = await send(upload, {
    method: 'OPTIONS', headers: {
      'origin': config.staffOrigin,
      'access-control-request-method': 'PUT',
      'access-control-request-headers': signedHeaders.join(','),
    },
  })
  const allowed = (preflight.headers.get('access-control-allow-headers') ?? '').toLowerCase().split(/,\s*/)
  assert(preflight.ok && preflight.headers.get('access-control-allow-origin') === config.staffOrigin
    && signedHeaders.every(header => allowed.includes(header)), 'Staging S3 did not authorize the exact browser preflight.')
  const put = () => send(upload, { method: 'PUT', headers: { ...headers, origin: config.staffOrigin }, body: fixture })
  const first = await put()
  assert(first.ok && first.headers.get('access-control-allow-origin') === config.staffOrigin, 'Staging S3 rejected the synthetic browser upload.')
  assert((await put()).status === 412, 'Staging S3 did not reject a repeated upload.')
  const completed = await staffApi('/api/documents/complete', { documentId: reservation.documentId })
  assert(completed.uploadStatus === 'verified', 'Hosted database did not persist a verified source.')
  const downloadTicket = await staffApi(`/api/documents/${reservation.documentId}/download-url`)
  const download = capability(downloadTicket.downloadUrl, config.storageHost)
  assert(download.searchParams.has('versionId'), 'Staging storage download is not bound to a version.')
  const response = await send(download, { headers: { origin: config.staffOrigin } })
  assert(response.ok && response.headers.get('access-control-allow-origin') === config.staffOrigin,
    'Staging S3 denied the staff origin on versioned download.')
  assert(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex') === checksum,
    'Staging downloaded fixture differs from the uploaded fixture.')
  console.log('PASS: hosted writer, temporary S3 credentials, CORS, write-once PUT and versioned fixture download.')
}

export async function checkProtectedStaging(env, request = fetch) {
  const observations = []
  for (const target of ['STAFF', 'DEMO']) {
    const origin = env[`DENTASSIST_STAGING_${target}_ORIGIN`]
    const candidate = URL.canParse(origin) ? new URL(origin) : null
    assert(candidate?.origin === origin && candidate.protocol === 'https:' && candidate.hostname.endsWith('.vercel.app'),
      'Use an exact protected Vercel origin for each target.')
    assert(!observations.some(item => item.origin === origin), 'Use distinct staff and demo origins.')
    const get = (route, headers = {}) => request(origin + route, {
      redirect: 'manual', headers, signal: AbortSignal.timeout(8000),
    })
    const anonymous = await get('/api/health')
    assert([401, 403, 302, 307].includes(anonymous.status), 'Signed-out request reached a protected candidate.')
    const bypass = env.DENTASSIST_STAGING_VERCEL_PROTECTION_BYPASS
    if (bypass) {
      const headers = { 'x-vercel-protection-bypass': bypass }
      const health = await get('/api/health', headers)
      assert(health.ok && (await health.json()).data?.status === 'ok', 'Protected runtime health failed.')
      const privateApi = await get('/api/dashboard/stats', headers)
      assert(privateApi.status === 401, 'Protected runtime did not require application authentication.')
      const html = await get(target === 'DEMO' ? '/demo' : '/login', { ...headers, accept: 'text/html' })
      assert(html.ok && /script-src [^;]+sha256-/.test(html.headers.get('content-security-policy') ?? ''),
        'Protected HTML did not enforce the reviewed hydration policy.')
    }
    observations.push({ target, origin, signedOutStatus: anonymous.status, runtimeChecked: Boolean(bypass) })
  }
  return observations.map(({ target, signedOutStatus, runtimeChecked }) => ({ target, signedOutStatus, runtimeChecked }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const mode = process.argv[2] ?? 'read-only'
    if (mode === 'read-only') console.log(JSON.stringify(await checkProtectedStaging(process.env)))
    else if (mode === 'aws' && process.env.DENTASSIST_APPROVED_STAGING_AWS_SMOKE === '1') await smokeHostedStaging(process.env, fetch, process.argv[3])
    else throw new Error('The AWS smoke requires mode aws and an explicitly approved scoped run.')
  }
  catch (error) {
    // Network and JSON parse errors can include request details. Never print their messages.
    console.error(error instanceof TypeError || error instanceof SyntaxError ? 'Staging smoke failed to read a response.' : error.message)
    process.exitCode = 1
  }
}
