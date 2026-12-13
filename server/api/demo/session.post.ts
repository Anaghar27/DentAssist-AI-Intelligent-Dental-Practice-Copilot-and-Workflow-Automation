import { z } from 'zod'
import { STAFF_ROLES } from '../../../shared/types/roles'
import { openDemoWorkspace } from '../../services/clinical-writer'
import { requireIdentity } from '../../utils/auth'
import { forbidden, notFound } from '../../utils/errors'

const schema = z.strictObject({ role: z.enum(STAFF_ROLES) })

export default defineApiHandler(async (event) => {
  const config = useRuntimeConfig(event)
  if (!config.public.demoEnabled) throw notFound()
  const identity = await requireIdentity(event)
  if (!identity.anonymous || !config.public.turnstileSiteKey || config.aiProviderMode !== 'mock' || config.insuranceProviderMode !== 'mock') {
    throw forbidden()
  }
  const { role } = await clinicalBody(event, schema)
  await openDemoWorkspace(event, identity.id, role)
  return { role }
})
