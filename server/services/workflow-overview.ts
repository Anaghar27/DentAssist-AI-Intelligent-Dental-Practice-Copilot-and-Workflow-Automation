import { z } from 'zod'
import { canReadCategory } from '../../shared/permissions'
import { clinicalStatus } from '../../shared/schemas/clinical'
import { editIntent, reviewDecision, workflowCategory, type workflowQuery } from '../../shared/schemas/review'
import type { DashboardStats, WorkflowList } from '../../shared/types/review'
import type { StaffContext } from '../utils/auth'
import { forbidden, internalError } from '../utils/errors'
import { totalPages } from '../utils/patients'

const workflowItem = z.strictObject({
  id: z.uuid(), resultId: z.uuid().nullable(), type: workflowCategory,
  status: clinicalStatus, version: z.number().int().positive(), patientCode: z.string(),
  createdAt: z.string(), updatedAt: z.string(),
})
const dashboardActivity = workflowItem.omit({ createdAt: true, updatedAt: true }).extend({
  eventId: z.uuid(), eventAt: z.string(), action: z.union([reviewDecision, editIntent]).nullable(),
})
const countSchema = z.number().int().nonnegative()
const dashboardStats = z.strictObject({
  documentsProcessed: countSchema, pendingReviews: countSchema, needsRevision: countSchema,
  approvedOutputs: countSchema, failures: countSchema, activity: dashboardActivity.array().max(10),
})

export async function workflowOverview(staff: StaffContext, query: z.infer<typeof workflowQuery>, pending = false): Promise<WorkflowList> {
  const { type, status, page, pageSize } = query
  if (type && !canReadCategory(staff.profile.role, type)) throw forbidden()
  const start = (page - 1) * pageSize
  let select = staff.client.from('workflows')
    .select('id,workflow_type,status,version,created_at,updated_at,patients!inner(patient_code),clinical_notes(id),insurance_records(id)', { count: 'exact' })
    .eq('patients.is_synthetic', true)
  if (type) select = select.eq('workflow_type', type)
  if (status) select = select.eq('status', status)
  else if (pending) select = select.in('status', ['pending_review', 'needs_revision'])
  const { data, error, count } = await select.order('updated_at', { ascending: false }).order('id', { ascending: false })
    .range(start, start + pageSize - 1)
  if (error && error.code !== 'PGRST103') throw internalError()
  const total = count ?? 0
  const result = (relation: { id: string }[] | { id: string } | null) => Array.isArray(relation) ? relation[0]?.id : relation?.id
  return {
    items: (data ?? []).map(row => ({
      id: row.id, resultId: result(row.clinical_notes) ?? result(row.insurance_records) ?? null,
      type: workflowCategory.parse(row.workflow_type), status: clinicalStatus.parse(row.status), version: row.version,
      patientCode: row.patients.patient_code, createdAt: row.created_at, updatedAt: row.updated_at,
    })),
    pagination: { page, pageSize, total, totalPages: totalPages(total, pageSize) },
  }
}

export async function scopedDashboard(staff: StaffContext): Promise<DashboardStats> {
  const { data, error } = await staff.client.rpc('review_dashboard_stats')
  if (error) throw internalError()
  return dashboardStats.parse(data)
}
