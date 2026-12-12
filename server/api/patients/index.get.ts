import { paginationQuerySchema } from '../../../shared/schemas/pagination'
import type { PatientListData } from '../../../shared/types/domain'

export default defineApiHandler(async (event): Promise<PatientListData> => {
  const { client, profile } = await requireStaff(event)
  requireCapability(profile, 'patients:read')
  const { page, pageSize } = paginationQuerySchema.parse(getQuery(event))

  const from = (page - 1) * pageSize
  const { data, error, count } = await client
    .from('patients')
    .select(PATIENT_SUMMARY_COLUMNS, { count: 'exact' })
    .order('patient_code', { ascending: true })
    .range(from, from + pageSize - 1)

  // PostgREST answers 416 (PGRST103) for a range beyond the end: treat as an empty page.
  if (error && error.code !== 'PGRST103') throw internalError()

  const total = count ?? 0
  return {
    items: (data ?? []).map(mapPatientRow),
    pagination: { page, pageSize, total, totalPages: totalPages(total, pageSize) },
  }
})
