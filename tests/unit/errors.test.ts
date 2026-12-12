import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { ApiError, describeValidationError, toErrorResponse } from '../../server/utils/errors'

describe('toErrorResponse', () => {
  it('maps ApiError to its status and safe message', () => {
    const { status, body } = toErrorResponse(new ApiError('FORBIDDEN'), 'req-1')
    expect(status).toBe(403)
    expect(body).toEqual({
      success: false,
      error: { code: 'FORBIDDEN', message: 'You do not have access to this resource.' },
      requestId: 'req-1',
    })
  })

  it('maps ZodError to 400 without echoing input values', () => {
    const result = z.object({ page: z.number() }).safeParse({ page: '<script>alert(1)</script>' })
    expect(result.success).toBe(false)
    const { status, body } = toErrorResponse(result.error, 'req-2')
    expect(status).toBe(400)
    expect(body.error.code).toBe('BAD_REQUEST')
    expect(body.error.message).toBe('Invalid request parameter(s): page.')
    expect(JSON.stringify(body)).not.toContain('script')
  })

  it('hides unexpected error details behind a generic 500', () => {
    const { status, body } = toErrorResponse(new Error('relation "secret_table" does not exist at /srv/app.js:1'), 'req-3')
    expect(status).toBe(500)
    expect(body.error).toEqual({ code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' })
  })

  it('handles non-Error throwables', () => {
    expect(toErrorResponse('boom', 'r').status).toBe(500)
    expect(toErrorResponse(null, 'r').status).toBe(500)
  })

  it('describeValidationError lists unique field paths', () => {
    const result = z.object({ a: z.string(), b: z.object({ c: z.number() }) }).safeParse({ a: 1, b: { c: 'x' } })
    expect(describeValidationError(result.error!)).toBe('Invalid request parameter(s): a, b.c.')
  })
})
