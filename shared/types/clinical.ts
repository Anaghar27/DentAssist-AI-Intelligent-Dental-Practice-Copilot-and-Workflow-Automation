import type { ClinicalDraft, ClinicalStatus, ClinicalWarning, SourceEvidence } from '../schemas/clinical'
import type { ReviewedClinical } from '../schemas/review'
import type { ReviewDetail } from './review'

export interface ClinicalDocument {
  id: string
  patientId: string
  filename: string
  mimeType: string
  sizeBytes: number
  checksum: string
  uploadStatus: 'pending' | 'verified' | 'rejected'
  createdAt: string
  verifiedAt: string | null
  sourceAvailable: boolean
}

export interface ClinicalSummary {
  id: string
  workflowId: string
  patientId: string
  documentId: string
  status: ClinicalStatus
  version: number
  createdAt: string
}

export interface ClinicalNote extends ClinicalSummary {
  generatedNote: ClinicalDraft | null
  requiresReview: boolean
  review: ReviewDetail<ReviewedClinical>
  evidence: SourceEvidence[]
  warnings: ClinicalWarning[]
  source: ClinicalDocument
  provider: string | null
}

export interface ClinicalUpload {
  documentId: string
  uploadUrl: string
  requiredHeaders: Record<string, string>
  expiresInSeconds: number
}
