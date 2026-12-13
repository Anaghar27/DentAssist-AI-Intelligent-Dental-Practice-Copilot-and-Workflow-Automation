import type { DashboardMetrics } from '../../../shared/types/domain'
import { requireStaff } from '../../utils/auth'
import { internalError } from '../../utils/errors'

export default defineApiHandler(async (event): Promise<DashboardMetrics> => {
  const { client } = await requireStaff(event)
  const now = new Date()
  const monday = new Date(now)
  monday.setUTCHours(0, 0, 0, 0)
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)

  // All counts use the caller's JWT, including the embedded workflow filter.
  const count = { head: true, count: 'exact' } as const
  const [pending, inProgress, approved, revisions] = await Promise.all([
    client.from('workflows').select('id', count).eq('status', 'pending_review'),
    client.from('documents').select('id,in_flight:workflows!workflows_document_fk(id)', count)
      .in('in_flight.status', ['submitted', 'processing'])
      .or('upload_status.eq.pending,in_flight.not.is.null'),
    client.from('reviews').select('id', count).eq('decision', 'approve')
      .gte('created_at', monday.toISOString()).lte('created_at', now.toISOString()),
    client.from('workflows').select('id', count).eq('status', 'needs_revision'),
  ])
  if ([pending, inProgress, approved, revisions].some(result => result.error || result.count === null)) {
    throw internalError()
  }
  return {
    pendingReviews: pending.count!,
    documentsInProgress: inProgress.count!,
    approvedThisWeek: approved.count!,
    needsRevision: revisions.count!,
  }
})
