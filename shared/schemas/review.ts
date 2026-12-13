import { z } from 'zod'
import { clinicalStatus, draftSchema } from './clinical'
import { reviewedInsuranceSchema } from './insurance'
import { paginationQuerySchema } from './pagination'

export const workflowCategory = z.enum(['clinical', 'insurance'])
export const reviewDecision = z.enum(['approve', 'reject', 'request_revision'])
export const editIntent = z.enum(['save', 'resubmit'])
export const reviewQueueStatus = z.enum(['pending_review', 'needs_revision'])

export const reviewTransitions = {
  pending_review: { save: 'pending_review', approve: 'approved', reject: 'rejected', request_revision: 'needs_revision' },
  needs_revision: { save: 'needs_revision', resubmit: 'pending_review' },
} as const

export type ReviewAction = z.infer<typeof reviewDecision> | z.infer<typeof editIntent>
export type ReviewDecision = z.infer<typeof reviewDecision>

export function nextReviewStatus(status: string, action: ReviewAction) {
  const transitions: Partial<Record<ReviewAction, z.infer<typeof clinicalStatus>>> | undefined
    = reviewTransitions[status as keyof typeof reviewTransitions]
  return transitions?.[action]
}

const version = z.number().int().min(1).max(2_147_483_647)
const reason = z.string().trim().min(1).max(4000)
export const reviewedClinicalSchema = draftSchema.omit({ requiresReview: true }).extend({
  missingInformation: z.array(z.string().min(1).max(160).refine(value => value.trim() === value)).max(20),
})
export type ReviewedClinical = z.infer<typeof reviewedClinicalSchema>
export const clinicalReviewValues = (draft: z.infer<typeof draftSchema>) => {
  const { subjective, objective, assessment, plan, missingInformation } = draft
  return { subjective, objective, assessment, plan, missingInformation }
}

const draftFields = {
  expectedVersion: version,
  intent: editIntent,
  correctionReason: reason,
}
export const clinicalCorrection = z.strictObject({ ...draftFields, payload: reviewedClinicalSchema })
export const insuranceCorrection = z.strictObject({ ...draftFields, payload: reviewedInsuranceSchema })
export const decisionRequest = z.strictObject({
  expectedVersion: version,
  decision: reviewDecision,
  comment: reason.optional(),
  acknowledgedWarnings: z.array(z.string().regex(/^[A-Z_]{1,40}$/)).max(30)
    .refine(items => new Set(items).size === items.length).default([]),
}).refine(input => input.decision === 'approve' || input.comment !== undefined, { path: ['comment'] })

export const pendingQuery = paginationQuerySchema.extend({ type: workflowCategory.optional(), status: reviewQueueStatus.optional() })
export const workflowQuery = paginationQuerySchema.extend({ type: workflowCategory.optional(), status: clinicalStatus.optional() })
