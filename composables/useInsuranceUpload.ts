import { MAX_PDF_BYTES, PDF_MIME } from '#shared/schemas/clinical'
import type { ClinicalUpload } from '#shared/types/clinical'

export async function uploadInsurancePdf(patientId: string, file: File, onProgress: (percent: number) => void) {
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== PDF_MIME)) throw new Error('Choose a PDF file.')
  if (!file.size || file.size > MAX_PDF_BYTES) throw new Error('Choose a nonempty PDF of 5 MiB or less.')
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const checksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  const upload = await clinicalRequest<ClinicalUpload>('/api/documents/upload-url', {
    patientId, documentType: 'insurance_pdf', filename: file.name, mimeType: PDF_MIME, sizeBytes: file.size, checksum,
  })
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest()
    const failed = () => reject(new Error('The PDF upload failed. Try again.'))
    request.open('PUT', upload.uploadUrl)
    request.timeout = 30_000
    for (const [header, value] of Object.entries(upload.requiredHeaders)) request.setRequestHeader(header, value)
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total))
    })
    request.addEventListener('load', () => request.status >= 200 && request.status < 300 ? resolve() : failed())
    request.addEventListener('error', failed)
    request.addEventListener('timeout', failed)
    request.send(file)
  })
  onProgress(100)
  await clinicalRequest('/api/documents/complete', { documentId: upload.documentId })
  return upload.documentId
}
