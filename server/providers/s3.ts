import { GetBucketVersioningCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3'
import { fromIni } from '@aws-sdk/credential-provider-ini'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { SIGNED_URL_SECONDS } from '../../shared/schemas/clinical'
import { ApiError, notFound } from '../utils/errors'
import { uploadSize, storageFormat, uploadHeaders, type StorageProvider, type UploadSpec } from './storage'

export function createS3Storage(region: string, bucket: string, prefix: string, credentials?: string | S3ClientConfig['credentials']): StorageProvider {
  if (!region || !bucket || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix)) throw new ApiError('UNAVAILABLE')
  const client = new S3Client({ region, credentials: typeof credentials === 'string' ? fromIni({ profile: credentials }) : credentials, maxAttempts: 1, requestChecksumCalculation: 'WHEN_REQUIRED', ignoreConfiguredEndpointUrls: true })
  const keyFor = (key: string) => {
    if (!/^(?:clinical\/[\da-f-]{36}\.txt|insurance\/[\da-f-]{36}\.pdf)$/.test(key)) throw new ApiError('UNAVAILABLE')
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
    const size = uploadSize(source)
    return new PutObjectCommand({
      Bucket: bucket,
      Key: keyFor(source.key),
      ContentType: storageFormat(source.key).mime,
      ContentLength: size,
      IfNoneMatch: '*',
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
      if (metadata?.httpStatusCode === 412) throw new ApiError('PRECONDITION_FAILED')
      if (metadata?.httpStatusCode === 404) throw notFound('Source bytes are unavailable.')
      throw new ApiError('UNAVAILABLE', 'Source storage is unavailable.')
    }
  }

  return {
    mode: 's3',
    signUpload: source => mapStorage(async () => {
      await checkVersioning()
      const requiredHeaders = { ...uploadHeaders(source.checksum, storageFormat(source.key).mime), 'if-none-match': '*' }
      // The browser sets Content-Length from the File body.
      const signable = new Set([...Object.keys(requiredHeaders), 'content-length'])
      const uploadUrl = await getSignedUrl(client, putCommand(source), {
        expiresIn: SIGNED_URL_SECONDS,
        signableHeaders: signable,
        unhoistableHeaders: new Set(['x-amz-checksum-sha256', 'x-amz-server-side-encryption']),
      })
      return { uploadUrl, requiredHeaders }
    }),
    put: (source, bytes) => mapStorage(async () => {
      await checkVersioning()
      if (uploadSize(source) !== bytes.length) throw new ApiError('INVALID_SOURCE')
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
          if (size > storageFormat(key).limit) throw new ApiError('PAYLOAD_TOO_LARGE')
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
      ResponseContentType: storageFormat(key).downloadMime,
      ResponseContentDisposition: `attachment; filename="${storageFormat(key).filename}"`,
      ResponseCacheControl: 'private, no-store',
    }), { expiresIn: SIGNED_URL_SECONDS })),
  }
}
