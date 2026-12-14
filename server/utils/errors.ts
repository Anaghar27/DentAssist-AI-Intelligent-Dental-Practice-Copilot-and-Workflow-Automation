import { getRequestHeader, getRequestURL } from 'h3'
import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import { ZodError } from 'zod'
import type { ApiErrorCode, ApiFailure, ApiSuccess } from '../../shared/types/api'

const DEFAULT_MESSAGES: Record<ApiErrorCode, string> = {
  BAD_REQUEST: 'The request is invalid.',
  UNAUTHENTICATED: 'Authentication is required.',
  FORBIDDEN: 'You do not have access to this resource.',
  NOT_FOUND: 'The requested resource was not found.',
  METHOD_NOT_ALLOWED: 'This method is not allowed.',
  INTERNAL_ERROR: 'An unexpected error occurred.',
  CONFLICT: 'This request conflicts with the current resource state.',
  PRECONDITION_FAILED: 'The source has already been uploaded.',
  PAYLOAD_TOO_LARGE: 'The source exceeds its size or content limits.',
  UNSUPPORTED_MEDIA_TYPE: 'The source format is unsupported.',
  INVALID_SOURCE: 'The source or submitted fields are invalid.',
  RATE_LIMITED: 'Too many requests. Try again later.',
  PROVIDER_FAILURE: 'The provider could not complete the request.',
  UNAVAILABLE: 'The service is unavailable.',
  TIMEOUT: 'The provider deadline expired.',
}

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  INTERNAL_ERROR: 500,
  CONFLICT: 409,
  PRECONDITION_FAILED: 412,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  INVALID_SOURCE: 422,
  RATE_LIMITED: 429,
  PROVIDER_FAILURE: 502,
  UNAVAILABLE: 503,
  TIMEOUT: 504,
}

/** An error whose code and message are safe to return to the client. */
export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status: number

  constructor(code: ApiErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGES[code])
    this.name = 'ApiError'
    this.code = code
    this.status = STATUS_BY_CODE[code]
  }
}

export const badRequest = (message?: string) => new ApiError('BAD_REQUEST', message)
export const unauthenticated = (message?: string) => new ApiError('UNAUTHENTICATED', message)
export const forbidden = (message?: string) => new ApiError('FORBIDDEN', message)
export const notFound = (message?: string) => new ApiError('NOT_FOUND', message)
export const internalError = () => new ApiError('INTERNAL_ERROR')

/** Summarize a Zod error without echoing user input back. */
export function describeValidationError(error: ZodError): string {
  const fields = [...new Set(error.issues.map(issue => issue.path.join('.') || 'request'))]
  return `Invalid request parameter(s): ${fields.join(', ')}.`
}

/** Map any thrown value to a safe status + envelope. Never leaks stack traces or DB internals. */
export function toErrorResponse(error: unknown, requestId: string): { status: number, body: ApiFailure } {
  let apiError: ApiError
  if (error instanceof ApiError) {
    apiError = error
  }
  else if (error instanceof ZodError) {
    apiError = badRequest(describeValidationError(error))
  }
  else {
    apiError = internalError()
  }
  return {
    status: apiError.status,
    body: {
      success: false,
      error: { code: apiError.code, message: apiError.message },
      requestId,
    },
  }
}

export function getRequestId(event: H3Event): string {
  const context = event.context as { requestId?: string }
  context.requestId ??= randomUUID()
  return context.requestId
}

function requireSameOriginMutation(event: H3Event) {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(event.method)) return
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site === 'cross-site' || site === 'same-site') throw forbidden()
  const origin = getRequestHeader(event, 'origin')
  if (origin !== undefined) {
    const configured = useRuntimeConfig(event).trustedWebOrigin
    const expected = configured || getRequestURL(event).origin
    const deploymentHost = process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'production'
      ? process.env.VERCEL_URL
      : undefined
    const deploymentOrigin = deploymentHost && /^[a-z0-9-]+\.vercel\.app$/.test(deploymentHost)
      && getRequestHeader(event, 'host') === deploymentHost
      ? 'https://' + deploymentHost
      : undefined
    if (origin !== expected && origin !== deploymentOrigin) throw forbidden()
  }
}

/**
 * Wrap an API handler with the standard response envelope, request ID and no-store caching.
 */
export function defineApiHandler<T>(handler: (event: H3Event) => Promise<T> | T) {
  return defineEventHandler(async (event: H3Event): Promise<ApiSuccess<T> | ApiFailure> => {
    const started = performance.now()
    const requestId = getRequestId(event)
    setResponseHeaders(event, {
      'cache-control': 'private, no-store',
      'x-request-id': requestId,
    })
    try {
      requireSameOriginMutation(event)
      const data = await handler(event)
      return { success: true, data, requestId }
    }
    catch (error) {
      const { status, body } = toErrorResponse(error, requestId)
      if (status >= 500 || status === 429) {
        const category = /^\/api\/(auth|clinical-notes|insurance|knowledge|education|documents|demo|dashboard|reviews|workflows|patients|audit)(?:[/?]|$)/u.exec(event.path)?.[1]
        console.error(JSON.stringify({
          event: 'api.failure', requestId, category: category ?? 'other',
          status, code: body.error.code, durationMs: Math.round(performance.now() - started),
        }))
      }
      setResponseStatus(event, status)
      return body
    }
  })
}
