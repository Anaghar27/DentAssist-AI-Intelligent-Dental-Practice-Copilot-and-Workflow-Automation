import type { ClinicalStatus } from './schemas/clinical'
import type { ReviewAction } from './schemas/review'
import type { WorkflowItem } from './types/review'

export const workflowLabels: Record<ClinicalStatus, string> = {
  submitted: 'Submitted', processing: 'Processing', pending_review: 'Pending review',
  needs_revision: 'Needs revision', approved: 'Approved', rejected: 'Rejected', failed: 'Failed',
}

export const reviewLabels: Record<ReviewAction, string> = {
  save: 'Saved corrections', resubmit: 'Resubmitted', approve: 'Approve',
  reject: 'Reject', request_revision: 'Request revision',
}

export function resultLink(item: Pick<WorkflowItem, 'type' | 'resultId'>) {
  if (!item.resultId) return undefined
  return `/${item.type === 'clinical' ? 'clinical-notes' : 'insurance'}/${item.resultId}`
}
