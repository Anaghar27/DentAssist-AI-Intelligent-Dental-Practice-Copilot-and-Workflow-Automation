export interface StoredSource {
  version: string
  size: number
  mime: string
}

export interface UploadSpec {
  key: string
  checksum: string
}

export interface StorageProvider {
  mode: 'mock' | 's3'
  signUpload: (source: UploadSpec) => Promise<{ uploadUrl: string, requiredHeaders: Record<string, string> }>
  put: (source: UploadSpec, bytes: Uint8Array) => Promise<string>
  head: (key: string, version?: string) => Promise<StoredSource>
  read: (key: string, version: string) => Promise<Uint8Array>
  signDownload: (key: string, version: string) => Promise<string>
}

export function uploadHeaders(checksum: string) {
  return {
    'content-type': 'text/plain',
    'x-amz-checksum-sha256': Buffer.from(checksum, 'hex').toString('base64'),
    'x-amz-server-side-encryption': 'AES256',
  }
}
