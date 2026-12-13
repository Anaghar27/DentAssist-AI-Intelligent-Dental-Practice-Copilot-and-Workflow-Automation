import { z } from 'zod'
import { clinicalStatus } from './clinical'
import { paginationQuerySchema } from './pagination'

export const INSURANCE_SCHEMA_VERSION = 'insurance-v1'
export const LEGACY_INSURANCE_NORMALIZATION_VERSION = 'pdf-lines-nfkc-v1'
export const INSURANCE_NORMALIZATION_VERSION = 'pdf-lines-nfkc-v2'
const normalizationVersion = z.enum([LEGACY_INSURANCE_NORMALIZATION_VERSION, INSURANCE_NORMALIZATION_VERSION])
export type InsuranceNormalization = z.infer<typeof normalizationVersion>
export const INSURANCE_PARSER_VERSION = 'unpdf-3.1.0'

const phrase = z.string().min(1).max(300).refine(value => value.trim() === value)
const text = phrase.nullable()
const date = z.iso.date().nullable()
const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable()
const percent = z.number().min(0).max(100).nullable()

export const tierSchema = z.strictObject({
  annualMaximumCents: money,
  individualDeductibleCents: money,
  familyDeductibleCents: money,
  preventivePct: percent,
  basicPct: percent,
  majorPct: percent,
  orthodonticPct: percent,
})

export const valuesSchema = z.strictObject({
  provider: text,
  planName: text,
  memberName: text,
  memberId: text,
  groupNumber: text,
  planType: z.enum(['PPO', 'HMO', 'EPO', 'indemnity', 'other']).nullable(),
  otherPlanTypeLabel: text,
  effectiveDate: date,
  benefitPeriod: z.strictObject({ start: date, end: date }),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  inNetwork: tierSchema,
  outOfNetwork: tierSchema,
  waitingPeriod: text,
  frequencyLimits: z.array(phrase).max(12).nullable(),
  exclusions: z.array(phrase).max(12).nullable(),
})

function consistent(value: z.infer<typeof valuesSchema>) {
  const { start, end } = value.benefitPeriod
  return (!start || !end || start <= end) && (value.planType === 'other') === (value.otherPlanTypeLabel !== null)
}

export const reviewedInsuranceSchema = valuesSchema.refine(consistent)

export function insuranceReviewValues(draft: InsuranceDraft): InsuranceValues {
  const { schemaVersion, parserVersion, normalizationVersion, missingFields, ...values } = draft
  return values
}

export const insuranceFieldPaths = Object.keys(valuesSchema.shape).flatMap((field) => {
  if (field === 'inNetwork' || field === 'outOfNetwork') return Object.keys(tierSchema.shape).map(key => `${field}.${key}`)
  if (field === 'benefitPeriod') return Object.keys(valuesSchema.shape.benefitPeriod.shape).map(key => `${field}.${key}`)
  return [field]
})

const fieldPath = z.enum(insuranceFieldPaths)
const citationShape = {
  fieldPath,
  page: z.number().int().min(1).max(15),
  quote: z.string().min(1).max(500),
}
export const insuranceEvidence = z.strictObject({
  ...citationShape,
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().positive(),
})
export const insuranceProposal = z.strictObject({
  values: valuesSchema,
  citations: z.strictObject(citationShape).array().max(100),
}).refine(value => consistent(value.values))
export const insuranceDraft = valuesSchema.extend({
  schemaVersion: z.literal(INSURANCE_SCHEMA_VERSION),
  parserVersion: z.literal(INSURANCE_PARSER_VERSION),
  normalizationVersion,
  missingFields: fieldPath.array().max(50),
}).refine(consistent)
export const insuranceWarning = z.strictObject({
  code: z.enum(['MISSING_IDENTIFIER', 'CONFLICT', 'UNSUPPORTED_EVIDENCE', 'EMPTY_PAGE', 'UNSUPPORTED_VALUE', 'AMBIGUOUS_TIER']),
  fieldPath: fieldPath.nullable(),
  severity: z.enum(['info', 'warning', 'blocking']),
  message: z.string().min(1).max(160),
})
export const insuranceExtract = z.strictObject({
  patientId: z.uuid(),
  documentId: z.uuid(),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_.-]{8,200}$/),
})
export const insuranceQuery = paginationQuerySchema.extend({ patientId: z.uuid().optional(), status: clinicalStatus.optional() })

export type InsuranceValues = z.infer<typeof valuesSchema>
export type InsuranceProposal = z.infer<typeof insuranceProposal>
export type InsuranceDraft = z.infer<typeof insuranceDraft>
export type InsuranceEvidence = z.infer<typeof insuranceEvidence>
export type InsuranceWarning = z.infer<typeof insuranceWarning>
