import { z } from 'zod'
import { paginationQuerySchema } from './pagination'

export const MAX_SOURCE_BYTES = 1_048_576
export const MAX_TRANSCRIPT_CHARACTERS = 20_000
export const TXT_MIME = 'text/plain'
export const SIGNED_URL_SECONDS = 300

export const MAX_PDF_BYTES = 5 * 1024 * 1024
export const PDF_MIME = 'application/pdf'
export const documentType = z.enum(['clinical_transcript', 'insurance_pdf'])
export type DocumentType = z.infer<typeof documentType>

const uuid = z.uuid()
export const uploadRequest = z.strictObject({
  patientId: uuid,
  documentType,
  filename: z.string().min(5).max(255).refine(name => !/[\\/]/.test(name) && !Array.from(name).some(char => char.charCodeAt(0) < 32)),
  mimeType: z.string().max(100),
  sizeBytes: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
})
export const completeRequest = z.strictObject({ documentId: uuid })
export const generationRequest = z.strictObject({
  patientId: uuid,
  transcript: z.string().optional(),
  documentId: uuid.optional(),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_.-]{8,200}$/),
}).refine(value => (value.transcript === undefined) !== (value.documentId === undefined), 'Exactly one source is required')

export const documentQuery = paginationQuerySchema.extend({
  patientId: uuid.optional(),
  documentType: documentType.default('clinical_transcript'),
  uploadStatus: z.enum(['pending', 'verified', 'rejected']).optional(),
})
export const clinicalStatus = z.enum(['submitted', 'processing', 'pending_review', 'needs_revision', 'approved', 'rejected', 'failed'])
export const noteQuery = paginationQuerySchema.extend({
  patientId: uuid.optional(),
  status: clinicalStatus.optional(),
})

const statement = z.string().min(1).max(600).refine(value => value === value.trim())
const field = z.string().regex(/^(subjective\.(chiefComplaint|duration)|assessment|(objective|plan)\.\d{1,2})$/)
export const draftSchema = z.strictObject({
  subjective: z.strictObject({ chiefComplaint: statement.nullable(), duration: statement.nullable() }),
  objective: z.array(statement).max(20),
  assessment: statement.nullable(),
  plan: z.array(statement).max(20),
  missingInformation: z.array(z.string().min(1).max(160)).max(20),
  requiresReview: z.literal(true),
})
export const proposedDraftSchema = draftSchema.extend({
  sourceEvidence: z.array(z.strictObject({ field, quote: statement })).max(43),
})
export const evidenceSchema = z.strictObject({
  field,
  quote: statement,
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
})
export const warningSchema = z.strictObject({
  code: z.enum(['UNSUPPORTED_EVIDENCE', 'MISSING_FACT', 'AMBIGUITY']),
  message: z.string().min(1).max(200),
})

export type ClinicalDraft = z.infer<typeof draftSchema>
export type ProposedDraft = z.infer<typeof proposedDraftSchema>
export type SourceEvidence = z.infer<typeof evidenceSchema>
export type ClinicalWarning = z.infer<typeof warningSchema>
export type ClinicalStatus = z.infer<typeof clinicalStatus>
