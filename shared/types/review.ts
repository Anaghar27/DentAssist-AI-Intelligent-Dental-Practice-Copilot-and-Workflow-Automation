import type { RecordCategory } from '../permissions'
import type { ClinicalStatus } from '../schemas/clinical'
import type { ReviewAction } from '../schemas/review'
import type { Pagination } from './domain'

export interface ReviewResult {
  id: string
  status: ClinicalStatus
  version: number
}

export interface ReviewEvent {
  id: string
  actorId: string
  action: ReviewAction
  reason: string | null
  previousVersion: number
  version: number
  createdAt: string
}

export interface ReviewDetail<Payload> {
  corrected: Payload | null
  approved: Payload | null
  approval: ReviewEvent | null
  history: ReviewEvent[]
}

export interface WorkflowItem {
  id: string
  resultId: string | null
  type: RecordCategory
  status: ClinicalStatus
  version: number
  patientCode: string
  createdAt: string
  updatedAt: string
}

export interface WorkflowList {
  items: WorkflowItem[]
  pagination: Pagination
}

export interface DashboardActivity extends Omit<WorkflowItem, 'createdAt' | 'updatedAt'> {
  eventId: string
  eventAt: string
  action: ReviewAction | null
}

export interface DashboardStats {
  documentsProcessed: number
  pendingReviews: number
  needsRevision: number
  approvedOutputs: number
  failures: number
  activity: DashboardActivity[]
}

export interface AuditItem {
  id: string
  actorId: string | null
  action: string
  type: RecordCategory | null
  status: ClinicalStatus | null
  changedFields: number | null
  resourceType: string
  resourceId: string
  previousVersion: number | null
  version: number | null
  createdAt: string
}
