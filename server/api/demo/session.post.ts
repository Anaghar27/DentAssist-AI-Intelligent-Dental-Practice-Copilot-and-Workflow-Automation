import { z } from 'zod'
import { STAFF_ROLES } from '../../../shared/types/roles'
import { openDemoWorkspace } from '../../services/clinical-writer'
import { requireIdentity, requireDemoProviderIsolation } from '../../utils/auth'
import { forbidden, notFound } from '../../utils/errors'

const schema = z.strictObject({ role: z.enum(STAFF_ROLES) })

export default defineApiHandler(async (event) => {
  const config = useRuntimeConfig(event)
  if (!config.public.demoEnabled) throw notFound()
  const identity = await requireIdentity(event)
  if (!identity.anonymous || !config.public.turnstileSiteKey) {
    throw forbidden()
  }
  requireDemoProviderIsolation(event)
  const { role } = await clinicalBody(event, schema)
  await openDemoWorkspace(event, identity.id, role)
  return { role }
})
