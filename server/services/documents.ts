import { awsCredentialsProvider } from '@vercel/oidc-aws-credentials-provider'
import type { H3Event } from 'h3'
import type { z } from 'zod'
import { type DocumentType, SIGNED_URL_SECONDS, type documentQuery, type uploadRequest } from '../../shared/schemas/clinical'
import type { InsuranceNormalization } from '../../shared/schemas/insurance'
import type { ClinicalDocument } from '../../shared/types/clinical'
import type { Database } from '../../shared/types/database'
import { demoStorage } from '../providers/demo-fixtures'
import { createS3Storage } from '../providers/s3'
import { mockStorage } from '../providers/mock-storage'
import { storageFormat, type StorageProvider } from '../providers/storage'
import { type StaffContext, requireStaff } from '../utils/auth'
import { ApiError, forbidden, internalError, notFound } from '../utils/errors'
import { requireCapability } from '../utils/permissions'
import { totalPages } from '../utils/patients'
import { clinicalWriter, consumeResourceQuota } from './clinical-writer'
import { parseInsurancePdf } from './insurance-pdf'
import { sha256, validateText } from './source-validation'

type DocumentRow = Pick<Database['public']['Tables']['documents']['Row'],
  'document_type' | 'id' | 'patient_id' | 'uploaded_by' | 'original_filename' | 'mime_type' | 'size_bytes' | 'checksum' | 'upload_status' | 'created_at' | 'verified_at' | 'storage_mode'>
export const DOCUMENT_COLUMNS = 'document_type, id, patient_id, uploaded_by, original_filename, mime_type, size_bytes, checksum, upload_status, created_at, verified_at, storage_mode'

export function documentCapability(type: DocumentType) {
  return type === 'insurance_pdf' ? 'insurance:read' : 'clinical:read'
}

function sourceWriter(event: H3Event, staff: StaffContext, type: string) {
  return clinicalWriter(event, staff.profile.id, type === 'insurance_pdf' ? 'insurance' : 'clinical')
}

export async function requireClinical(event: H3Event) {
  const staff = await requireStaff(event)
  requireCapability(staff.profile, 'clinical:read')
  return staff
}

let s3: StorageProvider | undefined
let insuranceS3: StorageProvider | undefined
export function sourceStorage(event: H3Event, type = 'clinical_transcript'): StorageProvider {
  const config = useRuntimeConfig(event)
  if (config.public.demoEnabled) return demoStorage
  if (config.storageProviderMode === 'mock') return mockStorage.provider
  if (config.storageProviderMode === 's3') {
    const { awsRegion, awsS3Bucket, awsS3Prefix, awsRoleArn, awsOidcAudience } = config
    if (process.env.VERCEL === '1') {
      if (!/^arn:aws:iam::[0-9]{12}:role\/[\w+=,.@/-]+$/.test(awsRoleArn) || !awsOidcAudience) {
        throw new ApiError('UNAVAILABLE', 'Federated storage credentials are required.')
      }
      return s3 ??= createS3Storage(awsRegion, awsS3Bucket, awsS3Prefix, awsCredentialsProvider({
        roleArn: awsRoleArn, audience: awsOidcAudience,
      }))
    }
    if (type === 'insurance_pdf') {
      const profile = 'dentassist-ai-storage'
      if (process.env.AWS_PROFILE !== profile) throw new ApiError('UNAVAILABLE', 'The restricted insurance storage profile is required.')
      return insuranceS3 ??= createS3Storage(awsRegion, awsS3Bucket, awsS3Prefix, profile)
    }
    return s3 ??= createS3Storage(awsRegion, awsS3Bucket, awsS3Prefix)
  }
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
  const result = await staff.client.from('patients').select('id, display_name').eq('id', id).eq('is_synthetic', true).maybeSingle()
  if (result.error) throw internalError()
  if (!result.data) throw notFound('Patient not found.')
  return result.data
}

export async function visibleDocument(staff: StaffContext, id: string, type: DocumentType | null = 'clinical_transcript') {
  let request = staff.client.from('documents').select(DOCUMENT_COLUMNS)
    .eq('id', id)
  if (type) request = request.eq('document_type', type)
  const result = await request.maybeSingle()
  if (result.error) throw internalError()
  if (!result.data) {
    // Keep the legacy denial for roles that had no access to the original document route.
    // The response is identical for a missing ID and other-category IDs for those roles.
    if (type === null) requireCapability(staff.profile, 'clinical:read')
    throw notFound('Document not found.')
  }
  return result.data as DocumentRow
}

export async function listDocuments(staff: StaffContext, query: z.infer<typeof documentQuery>) {
  const { page, pageSize, patientId, uploadStatus } = query
  const offset = (page - 1) * pageSize
  let request = staff.client.from('documents').select(DOCUMENT_COLUMNS, { count: 'exact' }).eq('document_type', query.documentType)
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
  if (staff.profile.demo) throw forbidden('Choose a supplied demo fixture.')
  requireCapability(staff.profile, documentCapability(input.documentType))
  await visiblePatient(staff, input.patientId)
  const insurance = input.documentType === 'insurance_pdf'
  const format = storageFormat(insurance ? 'insurance/' : 'clinical/')
  if (input.sizeBytes > format.limit) throw new ApiError('PAYLOAD_TOO_LARGE')
  const expectedExtension = insurance ? /\.pdf$/i : /\.txt$/i
  if (!expectedExtension.test(input.filename) || input.mimeType.toLowerCase() !== format.mime) throw new ApiError('UNSUPPORTED_MEDIA_TYPE')
  await consumeResourceQuota(event, staff.profile.id, insurance ? 'insurance' : 'clinical', 'reserve')
  const storage = sourceStorage(event, input.documentType)
  const write = sourceWriter(event, staff, input.documentType)
  const source = await write<{ id: string, key: string }>('reserve', { ...input, storageMode: storage.mode })
  const signed = await storage.signUpload({ key: source.key, checksum: input.checksum, sizeBytes: input.sizeBytes })
  return { documentId: source.id, ...signed, expiresInSeconds: SIGNED_URL_SECONDS }
}

async function verifiedBytes(storage: StorageProvider, source: { key: string, sizeBytes: number, checksum: string }, version?: string) {
  const head = await storage.head(source.key, version)
  if (head.size > storageFormat(source.key).limit) throw new ApiError('PAYLOAD_TOO_LARGE')
  if (head.size !== source.sizeBytes || !head.version || (version && head.version !== version)) throw new ApiError('INVALID_SOURCE')
  const bytes = await storage.read(source.key, head.version)
  if (bytes.byteLength !== source.sizeBytes || sha256(bytes) !== source.checksum) throw new ApiError('INVALID_SOURCE')
  return { bytes, mime: head.mime, version: head.version }
}

type SourceExpectation = { key: string, sizeBytes: number, checksum: string }

export async function verifyBytes(storage: StorageProvider, source: SourceExpectation, version?: string) {
  const value = await verifiedBytes(storage, source, version)
  return { text: validateText(value.bytes, value.mime), version: value.version }
}

export async function verifyPdfBytes(storage: StorageProvider, source: SourceExpectation, version?: string, normalization?: InsuranceNormalization) {
  const value = await verifiedBytes(storage, source, version)
  return { pages: await parseInsurancePdf(value.bytes, value.mime, undefined, normalization), version: value.version }
}

export async function completeDocument(event: H3Event, staff: StaffContext, id: string) {
  const row = await visibleDocument(staff, id, null)
  if (row.uploaded_by !== staff.profile.id) throw notFound('Document not found.')
  const storage = sourceStorage(event, row.document_type)
  const write = sourceWriter(event, staff, row.document_type)
  const target = { documentId: id, storageMode: storage.mode }
  let source = await write<PrivateSource>('storage', target)
  if (source.uploadStatus === 'pending') {
    await consumeResourceQuota(event, staff.profile.id, row.document_type === 'insurance_pdf' ? 'insurance' : 'clinical', 'complete')
    let version: string
    try {
      const verify = row.document_type === 'insurance_pdf' ? verifyPdfBytes : verifyBytes
      version = (await verify(storage, source)).version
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
  const source = await sourceWriter(event, staff, row.document_type)<PrivateSource>('storage', { documentId: row.id, storageMode: storage.mode })
  if (!source.version || source.uploadStatus !== 'verified') throw notFound('Verified source not found.')
  return { ...source, version: source.version }
}

export async function downloadSource(event: H3Event, staff: StaffContext, id: string) {
  const row = await visibleDocument(staff, id, null)
  await consumeResourceQuota(event, staff.profile.id, row.document_type === 'insurance_pdf' ? 'insurance' : 'clinical', 'download')
  const storage = sourceStorage(event, row.document_type)
  const source = await privateVerifiedSource(event, staff, row, storage)
  return { downloadUrl: await storage.signDownload(source.key, source.version), expiresInSeconds: SIGNED_URL_SECONDS }
}
