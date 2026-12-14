import { expect, it, vi } from 'vitest'
import { smokeHostedStaging } from '../../scripts/smoke-hosted-staging.mjs'

const env = {
  DENTASSIST_STAGING_STAFF_ORIGIN: 'https://staff.example.test',
  DENTASSIST_STAGING_DEMO_ORIGIN: 'https://demo.example.test',
  DENTASSIST_STAGING_DEMO_SUPABASE_ORIGIN: 'https://auth.example.test',
  DENTASSIST_STAGING_BUCKET: 'fixture-staging',
  DENTASSIST_STAGING_AWS_REGION: 'us-east-1',
  DENTASSIST_STAGING_SYNTHETIC_PATIENT_ID: '00000000-0000-4000-8000-000000000001',
  DENTASSIST_STAGING_STAFF_COOKIE: 'synthetic-test-cookie',
  DENTASSIST_STAGING_DEMO_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic-test-key',
}

it('stops before staff or object operations if the Auth project accepts signup without CAPTCHA', async () => {
  const request = vi.fn(async () => Response.json({}))
  await expect(smokeHostedStaging(env, request)).rejects.toThrow('did not explicitly reject')
  expect(request).toHaveBeenCalledOnce()
  expect(request).toHaveBeenCalledWith('https://auth.example.test/auth/v1/signup', expect.objectContaining({
    headers: { 'apikey': 'sb_publishable_synthetic-test-key', 'content-type': 'application/json' },
  }))
})

it('refuses a storage capability pointing outside the configured bucket before sending a PUT', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 'captcha_failed' }, { status: 400 }))
    .mockResolvedValueOnce(new Response('<button>Open demo</button>', { headers: { 'cache-control': 'private, no-store' } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { patientCode: 'DEMO-P001', isSynthetic: true } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { uploadUrl: 'https://elsewhere.example.test/fixture' } }))
  await expect(smokeHostedStaging(env, request)).rejects.toThrow('outside the approved staging bucket')
  expect(request).toHaveBeenCalledTimes(4)
})

it('checks one successful fixture upload and a denied replay without forwarding app credentials to S3', async () => {
  const { readFile } = await import('node:fs/promises')
  const fixture = await readFile(new URL('../../data/synthetic-transcripts/clinical-001.txt', import.meta.url))
  const capability = new URL('https://fixture-staging.s3.us-east-1.amazonaws.com/synthetic')
  capability.searchParams.set('X-Amz-Security-Token', 'mock-session')
  capability.searchParams.set('X-Amz-Signature', 'mock-signature')
  const browserHeaders = {
    'content-type': 'text/plain',
    'if-none-match': '*',
    'x-amz-checksum-sha256': 'mock-checksum',
    'x-amz-server-side-encryption': 'AES256',
  }
  capability.searchParams.set('X-Amz-SignedHeaders', ['content-length', ...Object.keys(browserHeaders)].join(';'))
  const download = new URL(capability)
  download.searchParams.set('versionId', 'mock-version')
  const cors = { 'access-control-allow-origin': env.DENTASSIST_STAGING_STAFF_ORIGIN }
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 'captcha_failed' }, { status: 400 }))
    .mockResolvedValueOnce(new Response('<button>Open demo</button>', { headers: { 'cache-control': 'private, no-store' } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { patientCode: 'DEMO-P001', isSynthetic: true } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { uploadUrl: capability.href, requiredHeaders: browserHeaders, documentId: 'fixture' } }))
    .mockResolvedValueOnce(new Response(null, { headers: { ...cors, 'access-control-allow-headers': Object.keys(browserHeaders).join(',') } }))
    .mockResolvedValueOnce(new Response(null, { headers: cors }))
    .mockResolvedValueOnce(new Response(null, { status: 412 }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { uploadStatus: 'verified' } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { downloadUrl: download.href } }))
    .mockResolvedValueOnce(new Response(Uint8Array.from(fixture), { headers: cors }))
  await smokeHostedStaging(env, request)
  const storageRequests = request.mock.calls.filter(([url]) => new URL(url).host === capability.host)
  expect(storageRequests.map(([, options]) => options.method ?? 'GET')).toEqual(['OPTIONS', 'PUT', 'PUT', 'GET'])
  for (const [, options] of storageRequests) {
    expect(options.headers).not.toHaveProperty('cookie')
    expect(options.headers).not.toHaveProperty('authorization')
    expect(options.headers).not.toHaveProperty('x-vercel-protection-bypass')
  }
})

it('the read-only lane checks only the two protected origins, with no writes', async () => {
  const { checkProtectedStaging } = await import('../../scripts/smoke-hosted-staging.mjs')
  const request = vi.fn(async () => new Response(null, { status: 401 }))
  await expect(checkProtectedStaging({
    ...env,
    DENTASSIST_STAGING_STAFF_ORIGIN: 'https://staff-fixture.vercel.app',
    DENTASSIST_STAGING_DEMO_ORIGIN: 'https://demo-fixture.vercel.app',
  }, request)).resolves.toHaveLength(2)
  expect(request.mock.calls).toHaveLength(2)
})
