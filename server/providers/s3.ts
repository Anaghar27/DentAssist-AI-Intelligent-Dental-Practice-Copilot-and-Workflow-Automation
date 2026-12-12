import { GetBucketVersioningCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { MAX_SOURCE_BYTES, SIGNED_URL_SECONDS, TXT_MIME } from '../../shared/schemas/clinical'
import { ApiError, notFound } from '../utils/errors'
import { uploadHeaders, type StorageProvider, type UploadSpec } from './storage'

export function createS3Storage(region: string, bucket: string, prefix: string): StorageProvider {
  if (!region || !bucket || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix)) throw new ApiError('UNAVAILABLE')
  const client = new S3Client({ region, maxAttempts: 1, requestChecksumCalculation: 'WHEN_REQUIRED', ignoreConfiguredEndpointUrls: true })
  const keyFor = (key: string) => {
    if (!/^clinical\/[\da-f-]{36}\.txt$/.test(key)) throw new ApiError('UNAVAILABLE')
    return `${prefix}/${key}`
  }
  const versionFor = (version?: string) => {
    if (!version || version === 'null') throw new ApiError('UNAVAILABLE', 'Storage versioning is required.')
    return version
  }
  const options = () => ({ abortSignal: AbortSignal.timeout(10_000) })

  async function checkVersioning() {
    const result = await client.send(new GetBucketVersioningCommand({ Bucket: bucket }), options())
    if (result.Status !== 'Enabled') throw new ApiError('UNAVAILABLE', 'Storage versioning is required.')
  }

  function putCommand(source: UploadSpec, body?: Uint8Array) {
    return new PutObjectCommand({
      Bucket: bucket,
      Key: keyFor(source.key),
      ContentType: TXT_MIME,
      ChecksumSHA256: uploadHeaders(source.checksum)['x-amz-checksum-sha256'],
      ServerSideEncryption: 'AES256',
      Body: body,
    })
  }

  async function mapStorage<T>(action: () => Promise<T>) {
    try {
      return await action()
    }
    catch (error) {
      if (error instanceof ApiError) throw error
      const metadata = (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata
      if (metadata?.httpStatusCode === 404) throw notFound('Source bytes are unavailable.')
      throw new ApiError('UNAVAILABLE', 'Source storage is unavailable.')
    }
  }

  return {
    mode: 's3',
    signUpload: source => mapStorage(async () => {
      await checkVersioning()
      const requiredHeaders = uploadHeaders(source.checksum)
      const uploadUrl = await getSignedUrl(client, putCommand(source), {
        expiresIn: SIGNED_URL_SECONDS,
        signableHeaders: new Set(Object.keys(requiredHeaders)),
        unhoistableHeaders: new Set(['x-amz-checksum-sha256', 'x-amz-server-side-encryption']),
      })
      return { uploadUrl, requiredHeaders }
    }),
    put: (source, bytes) => mapStorage(async () => {
      await checkVersioning()
      const result = await client.send(putCommand(source, bytes), options())
      return versionFor(result.VersionId)
    }),
    head: (key, version) => mapStorage(async () => {
      const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: keyFor(key), VersionId: version }), options())
      return { size: result.ContentLength ?? -1, mime: result.ContentType ?? '', version: versionFor(result.VersionId) }
    }),
    read: (key, version) => mapStorage(async () => {
      const result = await client.send(new GetObjectCommand({
        Bucket: bucket, Key: keyFor(key), VersionId: versionFor(version),
      }), options())
      const body = result.Body
      if (!body) throw notFound('Source bytes are unavailable.')
      const reader = body.transformToWebStream().getReader()
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        for (;;) {
          const next = await reader.read()
          if (next.done) break
          size += next.value.length
          if (size > MAX_SOURCE_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE')
          chunks.push(next.value)
        }
      }
      finally {
        await reader.cancel().catch(() => {})
        reader.releaseLock()
      }
      return Buffer.concat(chunks, size)
    }),
    signDownload: (key, version) => mapStorage(() => getSignedUrl(client, new GetObjectCommand({
      Bucket: bucket,
      Key: keyFor(key),
      VersionId: versionFor(version),
      ResponseContentType: 'text/plain; charset=utf-8',
      ResponseContentDisposition: 'attachment; filename="transcript.txt"',
      ResponseCacheControl: 'private, no-store',
    }), { expiresIn: SIGNED_URL_SECONDS })),
  }
}
