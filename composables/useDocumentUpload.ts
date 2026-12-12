import type { ApiResponse } from '#shared/types/api'
import type { ClinicalUpload } from '#shared/types/clinical'
import { MAX_SOURCE_BYTES, TXT_MIME } from '#shared/schemas/clinical'

export async function clinicalRequest<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  const response = await $fetch<ApiResponse<T>>(url, body === undefined
    ? { ignoreResponseError: true }
    : { method: 'POST', body, ignoreResponseError: true })
  if (!response.success) throw new Error(response.error.message)
  return response.data
}

export async function uploadTranscript(patientId: string, file: File) {
  if (!/\.txt$/i.test(file.name) || (file.type && file.type !== TXT_MIME)) throw new Error('Choose a UTF-8 .txt file.')
  if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('Choose a nonempty file of 1 MB or less.')
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const checksum = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
  const upload = await clinicalRequest<ClinicalUpload>('/api/documents/upload-url', {
    patientId, documentType: 'clinical_transcript', filename: file.name,
    mimeType: TXT_MIME, sizeBytes: file.size, checksum,
  })
  const response = await fetch(upload.uploadUrl, {
    method: 'PUT', headers: upload.requiredHeaders, body: file, credentials: 'omit', redirect: 'error',
  })
  if (!response.ok) throw new Error('The transcript upload failed. Choose the file and try again.')
  await clinicalRequest('/api/documents/complete', { documentId: upload.documentId })
  return upload.documentId
}
