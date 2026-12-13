import type { ClinicalStatus } from '../schemas/clinical'
import type { InsuranceDraft, InsuranceEvidence, InsuranceWarning } from '../schemas/insurance'
import type { ClinicalDocument } from './clinical'

export interface InsuranceSummary {
  id: string
  workflowId: string
  patientId: string
  documentId: string
  patientName: string
  patientCode: string
  filename: string
  status: ClinicalStatus
  createdAt: string
  provider: string | null
}

export interface InsuranceRecord extends InsuranceSummary {
  draft: InsuranceDraft | null
  evidence: Record<string, InsuranceEvidence[]>
  warnings: InsuranceWarning[]
  source: ClinicalDocument
  requiresReview: true
}
