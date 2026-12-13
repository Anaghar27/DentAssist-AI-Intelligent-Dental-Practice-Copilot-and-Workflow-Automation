import { ApiError } from '../utils/errors'

export function requireInferenceAvailable(mode: string, disabled: boolean) {
  if (mode === 'openai' && disabled) throw new ApiError('UNAVAILABLE', 'Live inference is disabled.')
}

function isTransient(error: unknown) {
  const value = error as { status?: number, name?: string } | null
  return value?.status === 408 || value?.status === 429
    || (typeof value?.status === 'number' && value.status >= 500)
    || value?.name === 'APIConnectionError' || value?.name === 'APIConnectionTimeoutError'
}

export async function extractWithDeadline<Input, Output>(
  provider: { extract: (input: Input, signal: AbortSignal) => Promise<Output> },
  input: Input, deadlineMs: number, onAttempt: (signal: AbortSignal) => void | Promise<void>,
) {
  const signal = AbortSignal.timeout(deadlineMs)
  return await new Promise<Output>((resolve, reject) => {
    const deadline = () => reject(new ApiError('TIMEOUT'))
    signal.addEventListener('abort', deadline, { once: true })
    void (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal.aborted) throw new ApiError('TIMEOUT')
        await onAttempt(signal)
        if (signal.aborted) throw new ApiError('TIMEOUT')
        try {
          return await provider.extract(input, signal)
        }
        catch (error) {
          if (signal.aborted) throw new ApiError('TIMEOUT')
          if (error instanceof ApiError) throw error
          if (attempt === 0 && isTransient(error)) continue
          throw new ApiError('PROVIDER_FAILURE')
        }
      }
      throw new ApiError('PROVIDER_FAILURE')
    })().then(resolve, reject).finally(() => signal.removeEventListener('abort', deadline))
  })
}
