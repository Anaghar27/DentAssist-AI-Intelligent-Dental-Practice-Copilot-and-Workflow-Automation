import { ApiError } from '../utils/errors'
import { MAX_PDF_BYTES, MAX_SOURCE_BYTES, PDF_MIME, TXT_MIME } from '../../shared/schemas/clinical'

export function storageFormat(key: string) {
  return key.startsWith('insurance/')
    ? { mime: PDF_MIME, limit: MAX_PDF_BYTES, filename: 'insurance.pdf', downloadMime: PDF_MIME }
    : { mime: TXT_MIME, limit: MAX_SOURCE_BYTES, filename: 'transcript.txt', downloadMime: 'text/plain; charset=utf-8' }
}

export interface StoredSource {
  version: string
  size: number
  mime: string
}

export interface UploadSpec {
  key: string
  checksum: string
  sizeBytes: number
}

export interface StorageProvider {
  mode: 'mock' | 's3'
  signUpload: (source: UploadSpec) => Promise<{ uploadUrl: string, requiredHeaders: Record<string, string> }>
  put: (source: UploadSpec, bytes: Uint8Array) => Promise<string>
  head: (key: string, version?: string) => Promise<StoredSource>
  read: (key: string, version: string) => Promise<Uint8Array>
  signDownload: (key: string, version: string) => Promise<string>
}

export function uploadHeaders(checksum: string, mime = TXT_MIME) {
  return {
    'content-type': mime,
    'x-amz-checksum-sha256': Buffer.from(checksum, 'hex').toString('base64'),
    'x-amz-server-side-encryption': 'AES256',
  }
}

export function uploadSize(source: UploadSpec) {
  const { sizeBytes } = source
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > storageFormat(source.key).limit) {
    throw new ApiError('INVALID_SOURCE', 'Invalid source upload size.')
  }
  return sizeBytes
}
