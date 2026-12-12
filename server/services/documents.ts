import type { H3Event } from 'h3'
import type { z } from 'zod'
import { MAX_SOURCE_BYTES, SIGNED_URL_SECONDS, TXT_MIME, type documentQuery, type uploadRequest } from '../../shared/schemas/clinical'
import type { ClinicalDocument } from '../../shared/types/clinical'
import type { Database } from '../../shared/types/database'
import { createS3Storage } from '../providers/s3'
import { mockStorage } from '../providers/mock-storage'
import type { StorageProvider } from '../providers/storage'
import { type StaffContext, requireStaff } from '../utils/auth'
import { ApiError, internalError, notFound } from '../utils/errors'
import { requireCapability } from '../utils/permissions'
import { totalPages } from '../utils/patients'
import { clinicalWriter } from './clinical-writer'
import { validateText } from './source-validation'

type DocumentRow = Pick<Database['public']['Tables']['documents']['Row'],
  'id' | 'patient_id' | 'uploaded_by' | 'original_filename' | 'mime_type' | 'size_bytes' | 'checksum' | 'upload_status' | 'created_at' | 'verified_at' | 'storage_mode'>
export const DOCUMENT_COLUMNS = 'id, patient_id, uploaded_by, original_filename, mime_type, size_bytes, checksum, upload_status, created_at, verified_at, storage_mode'

export async function requireClinical(event: H3Event) {
  const staff = await requireStaff(event)
  requireCapability(staff.profile, 'clinical:read')
  return staff
}

let s3: StorageProvider | undefined
export function sourceStorage(event: H3Event): StorageProvider {
  const config = useRuntimeConfig(event)
  if (config.storageProviderMode === 'mock') return mockStorage.provider
  if (config.storageProviderMode === 's3') return s3 ??= createS3Storage(config.awsRegion, config.awsS3Bucket, config.awsS3Prefix)
  throw new ApiError('UNAVAILABLE')
}

export function documentSummary(row: DocumentRow): ClinicalDocument {
  const uploadStatus = row.upload_status as ClinicalDocument['uploadStatus']
  return {
    id: row.id, patientId: row.patient_id, filename: row.original_filename, mimeType: row.mime_type,
    sizeBytes: row.size_bytes, checksum: row.checksum, uploadStatus, createdAt: row.created_at,
    verifiedAt: row.verified_at, sourceAvailable: uploadStatus === 'verified' && row.storage_mode !== null,
  }
}

export async function visiblePatient(staff: StaffContext, id: string) {
  const result = await staff.client.from('patients').select('id').eq('id', id).eq('is_synthetic', true).maybeSingle()
  if (result.error) throw internalError()
  if (!result.data) throw notFound('Patient not found.')
}

export async function visibleDocument(staff: StaffContext, id: string) {
  const result = await staff.client.from('documents').select(DOCUMENT_COLUMNS)
    .eq('id', id).eq('document_type', 'clinical_transcript').maybeSingle()
  if (result.error) throw internalError()
  if (!result.data) throw notFound('Document not found.')
  return result.data as DocumentRow
}

export async function listDocuments(staff: StaffContext, query: z.infer<typeof documentQuery>) {
  const { page, pageSize, patientId, uploadStatus } = query
  const offset = (page - 1) * pageSize
  let request = staff.client.from('documents').select(DOCUMENT_COLUMNS, { count: 'exact' }).eq('document_type', 'clinical_transcript')
  if (patientId) request = request.eq('patient_id', patientId)
  if (uploadStatus) request = request.eq('upload_status', uploadStatus)
  const { data, count, error } = await request.order('created_at', { ascending: false }).order('id').range(offset, offset + pageSize - 1)
  if (error && error.code !== 'PGRST103') throw internalError()
  const total = count ?? 0
  return { items: (data ?? []).map(documentSummary), pagination: { page, pageSize, total, totalPages: totalPages(total, pageSize) } }
}

interface PrivateSource {
  id: string
  key: string
  version: string | null
  uploadStatus: ClinicalDocument['uploadStatus']
  sizeBytes: number
  checksum: string
}

export async function reserveUpload(event: H3Event, staff: StaffContext, input: z.infer<typeof uploadRequest>) {
  await visiblePatient(staff, input.patientId)
  if (input.sizeBytes > MAX_SOURCE_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE')
  if (!/\.txt$/i.test(input.filename) || input.mimeType.toLowerCase() !== TXT_MIME) throw new ApiError('UNSUPPORTED_MEDIA_TYPE')
  const storage = sourceStorage(event)
  const write = clinicalWriter(event, staff.profile.id)
  const source = await write<{ id: string, key: string }>('reserve', { ...input, storageMode: storage.mode })
  const signed = await storage.signUpload({ key: source.key, checksum: input.checksum })
  return { documentId: source.id, ...signed, expiresInSeconds: SIGNED_URL_SECONDS }
}

export async function verifyBytes(storage: StorageProvider, source: { key: string, sizeBytes: number, checksum: string }, version?: string) {
  const head = await storage.head(source.key, version)
  if (head.size > MAX_SOURCE_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE')
  if (head.size !== source.sizeBytes || !head.version || (version && head.version !== version)) throw new ApiError('INVALID_SOURCE')
  const bytes = await storage.read(source.key, head.version)
  return { text: validateText(bytes, head.mime, source), version: head.version }
}

export async function completeDocument(event: H3Event, staff: StaffContext, id: string) {
  const row = await visibleDocument(staff, id)
  if (row.uploaded_by !== staff.profile.id) throw notFound('Document not found.')
  const storage = sourceStorage(event)
  const write = clinicalWriter(event, staff.profile.id)
  const target = { documentId: id, storageMode: storage.mode }
  let source = await write<PrivateSource>('storage', target)
  if (source.uploadStatus === 'pending') {
    let version: string
    try {
      version = (await verifyBytes(storage, source)).version
    }
    catch (error) {
      if (error instanceof ApiError && ['PAYLOAD_TOO_LARGE', 'INVALID_SOURCE', 'UNSUPPORTED_MEDIA_TYPE'].includes(error.code)) {
        const result = await write<PrivateSource>('reject', target)
        if (result.uploadStatus === 'verified') return { documentId: id, uploadStatus: 'verified', sizeBytes: result.sizeBytes }
      }
      if (error instanceof ApiError && error.code === 'NOT_FOUND') throw new ApiError('CONFLICT', 'The upload is not available yet.')
      throw error
    }
    source = await write<PrivateSource>('verify', { ...target, version })
  }
  if (source.uploadStatus !== 'verified') throw new ApiError('CONFLICT', 'This upload cannot be completed.')
  return { documentId: id, uploadStatus: 'verified', sizeBytes: source.sizeBytes }
}

export async function privateVerifiedSource(event: H3Event, staff: StaffContext, row: DocumentRow, storage: StorageProvider) {
  if (row.upload_status !== 'verified' || row.storage_mode !== storage.mode) throw notFound('Verified source not found.')
  const source = await clinicalWriter(event, staff.profile.id)<PrivateSource>('storage', { documentId: row.id, storageMode: storage.mode })
  if (!source.version || source.uploadStatus !== 'verified') throw notFound('Verified source not found.')
  return { ...source, version: source.version }
}

export async function downloadSource(event: H3Event, staff: StaffContext, id: string) {
  const row = await visibleDocument(staff, id)
  const storage = sourceStorage(event)
  const source = await privateVerifiedSource(event, staff, row, storage)
  return { downloadUrl: await storage.signDownload(source.key, source.version), expiresInSeconds: SIGNED_URL_SECONDS }
}
