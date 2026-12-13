import { clinicalStatus } from '../../shared/schemas/clinical'
import { paginationQuerySchema } from '../../shared/schemas/pagination'
import { workflowCategory } from '../../shared/schemas/review'
import type { Pagination } from '../../shared/types/domain'
import type { AuditItem } from '../../shared/types/review'
import { requireStaff } from '../utils/auth'
import { internalError } from '../utils/errors'
import { totalPages } from '../utils/patients'
import { requireCapability } from '../utils/permissions'

export default defineApiHandler(async (event): Promise<{ items: AuditItem[], pagination: Pagination }> => {
  const { client, profile } = await requireStaff(event)
  requireCapability(profile, 'audit:read')
  const { page, pageSize } = paginationQuerySchema.parse(getQuery(event))
  const start = (page - 1) * pageSize
  const { data, error, count } = await client.from('audit_logs')
    .select('id,actor_id,action,resource_type,resource_id,previous_version,new_version,created_at,type:metadata->>workflow_type,status:metadata->>status,changed_fields:metadata->>changed_fields_count', { count: 'exact' })
    .order('created_at', { ascending: false }).order('id', { ascending: false }).range(start, start + pageSize - 1)
  if (error && error.code !== 'PGRST103') throw internalError()
  const total = count ?? 0
  return {
    items: (data ?? []).map(row => ({
      id: row.id, actorId: row.actor_id, action: row.action, type: workflowCategory.safeParse(row.type).data ?? null,
      status: clinicalStatus.safeParse(row.status).data ?? null,
      changedFields: typeof row.changed_fields === 'string' && /^\d{1,2}$/.test(row.changed_fields) ? Number(row.changed_fields) : null,
      resourceType: row.resource_type, resourceId: row.resource_id, previousVersion: row.previous_version,
      version: row.new_version, createdAt: row.created_at,
    })),
    pagination: { page, pageSize, total, totalPages: totalPages(total, pageSize) },
  }
})
