import { ApiError } from './errors'

const windows = new Map<string, { count: number, endsAt: number }>()

export function limitInsuranceRequests(actor: string, action: 'reserve' | 'extract') {
  const now = Date.now()
  const key = `${actor}:${action}`
  const current = windows.get(key)
  if (current && current.endsAt > now) {
    const limit = action === 'reserve' ? 30 : 20
    if (current.count >= limit) throw new ApiError('RATE_LIMITED')
    current.count++
    return
  }
  for (const [id, window] of windows) {
    if (window.endsAt <= now) windows.delete(id)
  }
  windows.set(key, { count: 1, endsAt: now + 60_000 })
}
