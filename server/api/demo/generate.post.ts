import { z } from 'zod'
import { demoFixtures, readDemoFixture } from '../../providers/demo-fixtures'
import { generateClinicalNote } from '../../services/clinical-notes'
import { consumeResourceQuota, demoFixtureSource } from '../../services/clinical-writer'
import { visiblePatient } from '../../services/documents'
import { extractInsurance } from '../../services/insurance-records'
import { requireStaff } from '../../utils/auth'
import { forbidden } from '../../utils/errors'
import { requireCapability } from '../../utils/permissions'

const schema = z.strictObject({ category: z.enum(['clinical', 'insurance']), patientId: z.uuid(), idempotencyKey: z.uuid() })

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  if (!staff.profile.demo) throw forbidden()
  const { category, patientId, idempotencyKey } = await clinicalBody(event, schema)
  requireCapability(staff.profile, `${category}:read`)
  const patient = await visiblePatient(staff, patientId)
  // Existing workspaces keep their original case until expiry.
  const version = patient.display_name === 'Maya Bennett' ? 'bennett' : 'legacy'
  const fixture = demoFixtures[version][category]
  await readDemoFixture(version === 'bennett' ? 'demo-bennett' : `demo-${category}`, fixture)
  await consumeResourceQuota(event, staff.profile.id, category, 'reserve')
  const documentId = await demoFixtureSource(event, staff.profile.id, category, patientId, fixture)
  const input = { patientId, documentId, idempotencyKey }
  if (category === 'clinical') {
    const result = await generateClinicalNote(event, staff, input, version === 'bennett')
    return { id: result.note.id }
  }
  const result = await extractInsurance(event, staff, input, version === 'bennett')
  return { id: result.record.id }
})
