import { GetBucketVersioningCommand, S3Client } from '@aws-sdk/client-s3'
import { afterEach, expect, it, vi } from 'vitest'
import { createS3Storage } from '../../server/providers/s3'
import { MAX_PDF_BYTES } from '../../shared/schemas/clinical'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('signs the exact byte length and a conditional PUT using the installed AWS SDK', async () => {
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'synthetic-review')
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'synthetic-review-secret')
  vi.stubEnv('AWS_SESSION_TOKEN', '')
  vi.stubEnv('AWS_PROFILE', '')
  const send = vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (command) => {
    expect(command).toBeInstanceOf(GetBucketVersioningCommand)
    return { Status: 'Enabled' }
  })
  const storage = createS3Storage('us-east-2', 'dentassist-synthetic-test', 'demo')
  const source = { key: 'insurance/00000000-0000-4000-8000-000000000041.pdf', checksum: 'a'.repeat(64), sizeBytes: 321 }
  const upload = await storage.signUpload(source)
  const headers = new URL(upload.uploadUrl).searchParams.get('X-Amz-SignedHeaders')?.split(';')
  expect(headers).toEqual(expect.arrayContaining(['content-length', 'content-type', 'if-none-match', 'x-amz-checksum-sha256']))
  expect(upload.requiredHeaders['if-none-match']).toBe('*')
  expect(upload.requiredHeaders).not.toHaveProperty('content-length')
  const other = await storage.signUpload({ ...source, sizeBytes: 322 })
  expect(new URL(other.uploadUrl).searchParams.get('X-Amz-Signature'))
    .not.toBe(new URL(upload.uploadUrl).searchParams.get('X-Amz-Signature'))
  await expect(storage.signUpload({ ...source, sizeBytes: MAX_PDF_BYTES + 1 })).rejects.toMatchObject({ code: 'INVALID_SOURCE' })
  expect(send).toHaveBeenCalledTimes(3)
})
