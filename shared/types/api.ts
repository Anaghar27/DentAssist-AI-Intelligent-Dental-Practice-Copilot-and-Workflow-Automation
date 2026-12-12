export type ApiErrorCode
  = | 'BAD_REQUEST'
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'METHOD_NOT_ALLOWED'
    | 'INTERNAL_ERROR'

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
