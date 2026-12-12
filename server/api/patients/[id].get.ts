import { uuidParamSchema } from '../../../shared/schemas/params'
import type { PatientSummary } from '../../../shared/types/domain'

export default defineApiHandler(async (event): Promise<PatientSummary> => {
  const { client, profile } = await requireStaff(event)
  requireCapability(profile, 'patients:read')

  const parsed = uuidParamSchema.safeParse({ id: getRouterParam(event, 'id') })
  if (!parsed.success) throw badRequest('Patient id must be a valid UUID.')

  const { data, error } = await client
    .from('patients')
    .select(PATIENT_SUMMARY_COLUMNS)
    .eq('id', parsed.data.id)
    .maybeSingle()

  if (error) throw internalError()
  // Missing and not-visible are indistinguishable by design.
  if (!data) throw notFound('Patient not found.')
  return mapPatientRow(data)
})
