import { ApiError } from '../utils/errors'
import type { ClinicalProvider, ProviderOutput } from '../providers/clinical-ai'

function isTransient(error: unknown) {
  const value = error as { status?: number, name?: string } | null
  return value?.status === 408 || value?.status === 429
    || (typeof value?.status === 'number' && value.status >= 500)
    || value?.name === 'APIConnectionError' || value?.name === 'APIConnectionTimeoutError'
}

export async function extractWithDeadline(provider: ClinicalProvider, text: string, deadlineMs: number, onAttempt: () => void) {
  const signal = AbortSignal.timeout(deadlineMs)
  return await new Promise<ProviderOutput>((resolve, reject) => {
    const deadline = () => reject(new ApiError('TIMEOUT'))
    signal.addEventListener('abort', deadline, { once: true })
    void (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal.aborted) throw new ApiError('TIMEOUT')
        onAttempt()
        try {
          return await provider.extract(text, signal)
        }
        catch (error) {
          if (signal.aborted) throw new ApiError('TIMEOUT')
          if (attempt === 0 && isTransient(error)) continue
          throw new ApiError('PROVIDER_FAILURE')
        }
      }
      throw new ApiError('PROVIDER_FAILURE')
    })().then(resolve, reject).finally(() => signal.removeEventListener('abort', deadline))
  })
}
