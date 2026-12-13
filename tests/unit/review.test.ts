import { describe, expect, it } from 'vitest'
import { canReviewCategory } from '../../shared/permissions'
import { valuesSchema, reviewedInsuranceSchema } from '../../shared/schemas/insurance'
import { clinicalCorrection, decisionRequest, nextReviewStatus, type ReviewAction } from '../../shared/schemas/review'

describe('review state machine and input', () => {
  const transitions = {
    pending_review: ['pending_review', undefined, 'approved', 'rejected', 'needs_revision'],
    needs_revision: ['needs_revision', 'pending_review', undefined, undefined, undefined],
    approved: [], rejected: [], submitted: [], processing: [], failed: [],
  }
  const actions: ReviewAction[] = ['save', 'resubmit', 'approve', 'reject', 'request_revision']
  for (const [state, targets] of Object.entries(transitions)) {
    it(`allows only declared actions from ${state}`, () => {
      actions.forEach((action, index) => expect(nextReviewStatus(state, action)).toBe(targets[index]))
    })
  }

  it('uses the same role capability for editing and deciding', () => {
    expect(['dentist', 'assistant', 'admin_staff', 'practice_admin'].map(role => [
      canReviewCategory(role as Parameters<typeof canReviewCategory>[0], 'clinical'),
      canReviewCategory(role as Parameters<typeof canReviewCategory>[0], 'insurance'),
    ])).toEqual([[true, false], [false, false], [false, true], [false, true]])
  })

  it('requires a strict SOAP payload and bounded correction reason', () => {
    const payload = { subjective: { chiefComplaint: null, duration: null }, objective: [], assessment: null, plan: [], missingInformation: [] }
    const input = { expectedVersion: 1, intent: 'save', payload, correctionReason: 'Source confirms missing fields.' }
    expect(clinicalCorrection.safeParse(input).success).toBe(true)
    expect(clinicalCorrection.safeParse({ ...input, actorId: 'forged' }).success).toBe(false)
    expect(clinicalCorrection.safeParse({ ...input, correctionReason: ' \t ' }).success).toBe(false)
    expect(clinicalCorrection.safeParse({ ...input, payload: { ...payload, requiresReview: true } }).success).toBe(false)
  })

  it('requires reject and revision reasons and unique acknowledgment codes', () => {
    for (const decision of ['reject', 'request_revision']) {
      expect(decisionRequest.safeParse({ decision, expectedVersion: 1 }).success).toBe(false)
      expect(decisionRequest.safeParse({ decision, expectedVersion: 1, comment: 'Synthetic reason.' }).success).toBe(true)
    }
    const input = { decision: 'approve', expectedVersion: 1, acknowledgedWarnings: ['MISSING_FACT'] }
    expect(decisionRequest.safeParse(input).success).toBe(true)
    expect(decisionRequest.safeParse({ ...input, acknowledgedWarnings: ['MISSING_FACT', 'MISSING_FACT'] }).success).toBe(false)
    expect(decisionRequest.safeParse({ ...input, expectedVersion: 1.5 }).success).toBe(false)
  })

  it('preserves cents, tiers and missing fields while rejecting bad dates and numeric values', () => {
    const emptyTier = Object.fromEntries(Object.keys(valuesSchema.shape.inNetwork.shape).map(key => [key, null]))
    const payload = {
      ...Object.fromEntries(Object.keys(valuesSchema.shape).map(key => [key, null])),
      currency: 'USD', benefitPeriod: { start: '2026-01-01', end: '2026-12-31' },
      inNetwork: { ...emptyTier, annualMaximumCents: 0 }, outOfNetwork: { ...emptyTier, basicPct: 75.5 },
    }
    expect(reviewedInsuranceSchema.parse(payload)).toEqual(payload)
    expect(reviewedInsuranceSchema.safeParse({ ...payload, benefitPeriod: { start: '2026-12-01', end: '2026-11-01' } }).success).toBe(false)
    expect(reviewedInsuranceSchema.safeParse({ ...payload, effectiveDate: '2026-02-29' }).success).toBe(false)
    expect(reviewedInsuranceSchema.safeParse({ ...payload, inNetwork: { ...emptyTier, annualMaximumCents: 1.5 } }).success).toBe(false)
    expect(reviewedInsuranceSchema.safeParse({ ...payload, outOfNetwork: { ...emptyTier, basicPct: 101 } }).success).toBe(false)
  })
})
