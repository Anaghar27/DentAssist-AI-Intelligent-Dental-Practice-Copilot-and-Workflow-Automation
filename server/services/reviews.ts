import type { H3Event } from 'h3'
import { z } from 'zod'
import type { RecordCategory } from '../../shared/permissions'
import { clinicalStatus } from '../../shared/schemas/clinical'
import { clinicalCorrection, decisionRequest, editIntent, insuranceCorrection, reviewDecision } from '../../shared/schemas/review'
import type { ReviewDetail, ReviewEvent, ReviewResult } from '../../shared/types/review'
import { requireStaff, type StaffContext } from '../utils/auth'
import { boundedBody } from '../utils/clinical-body'
import { ApiError, badRequest, forbidden, internalError, notFound } from '../utils/errors'
import { requireCapability } from '../utils/permissions'

const mutationResult = z.strictObject({ id: z.uuid(), status: clinicalStatus, version: z.number().int().positive() })

export async function mutateReview(event: H3Event, category: RecordCategory, isDecision: boolean): Promise<ReviewResult> {
  const staff = await requireStaff(event)
  requireCapability(staff.profile, `${category}:approve`)
  const id = clinicalId(event)
  const bytes = await boundedBody(event, 256 * 1024)
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  }
  catch {
    throw badRequest()
  }

  const schema = isDecision ? decisionRequest : category === 'clinical' ? clinicalCorrection : insuranceCorrection
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    if (parsed.error.issues.some(issue => issue.code === 'unrecognized_keys')) throw badRequest()
    throw new ApiError('INVALID_SOURCE', 'Check the corrected fields, decision reason and warning acknowledgments.')
  }
  const { data, error } = await staff.client.rpc('mutate_review', { category, result_id: id, request: parsed.data })
  if (error?.code === '42501') throw forbidden()
  if (error?.code === 'P0002') throw notFound()
  if (error?.code === '55000') throw new ApiError('CONFLICT', 'This version or action is no longer current. Load the latest record before continuing.')
  if (error?.code === '22023') throw new ApiError('INVALID_SOURCE', 'Check the verified source, required fields and warning acknowledgments.')
  if (error) throw internalError()
  return mutationResult.parse(data)
}

export async function reviewDetail<Payload>(
  staff: StaffContext, workflowId: string, resultVersion: number, status: string, corrected: unknown, schema: z.ZodType<Payload>,
): Promise<ReviewDetail<Payload>> {
  // The result and workflow were read together. Ignore events that committed after that read.
  const { data, error } = await staff.client.from('reviews')
    .select('id,reviewer_id,decision,edit_intent,comment,correction_reason,previous_version,resulting_version,reviewed_snapshot,created_at')
    .eq('workflow_id', workflowId).lte('resulting_version', resultVersion).order('resulting_version', { ascending: false }).limit(50)
  if (error) throw internalError()

  const history: ReviewEvent[] = data.map(row => ({
    id: row.id,
    actorId: row.reviewer_id,
    action: row.decision === null ? editIntent.parse(row.edit_intent) : reviewDecision.parse(row.decision),
    reason: row.comment ?? row.correction_reason,
    previousVersion: row.previous_version,
    version: row.resulting_version,
    createdAt: row.created_at,
  }))
  const newest = data[0]
  const approved = status === 'approved' && newest?.decision === 'approve' && newest.resulting_version === resultVersion
    ? schema.safeParse(newest.reviewed_snapshot).data ?? null
    : null
  return {
    corrected: schema.safeParse(corrected).data ?? null,
    approved,
    approval: approved === null ? null : history[0]!,
    history,
  }
}
