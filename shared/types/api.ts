export type ApiErrorCode
  = | 'BAD_REQUEST'
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'METHOD_NOT_ALLOWED'
    | 'INTERNAL_ERROR'
    | 'CONFLICT'
    | 'PRECONDITION_FAILED'
    | 'PAYLOAD_TOO_LARGE'
    | 'UNSUPPORTED_MEDIA_TYPE'
    | 'INVALID_SOURCE'
    | 'RATE_LIMITED'
    | 'PROVIDER_FAILURE'
    | 'UNAVAILABLE'
    | 'TIMEOUT'

export interface ApiSuccess<T> {
  success: true
  data: T
  requestId: string
}

export interface ApiFailure {
  success: false
  error: {
    code: ApiErrorCode
    message: string
  }
  requestId: string
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure
