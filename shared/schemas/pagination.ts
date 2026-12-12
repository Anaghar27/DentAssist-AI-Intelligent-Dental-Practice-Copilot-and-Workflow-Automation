import { z } from 'zod'

export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100
export const MAX_PAGE = 10_000

const positiveIntFromQuery = (max: number, fallback: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, 'must be a positive integer')
    .transform(Number)
    .pipe(z.number().int().min(1).max(max))
    .optional()
    .transform(value => value ?? fallback)

export const paginationQuerySchema = z
  .object({
    page: positiveIntFromQuery(MAX_PAGE, 1),
    pageSize: positiveIntFromQuery(MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE),
  })
  .strict()

export type PaginationQuery = z.infer<typeof paginationQuerySchema>
