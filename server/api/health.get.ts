import type { HealthData } from '../../shared/types/domain'

export default defineApiHandler((): HealthData => ({
  status: 'ok',
  service: 'dentassist-ai',
  time: new Date().toISOString(),
}))
