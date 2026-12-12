import { z } from 'zod'

export const uuidParamSchema = z.object({
  id: z.uuid(),
})

export type UuidParam = z.infer<typeof uuidParamSchema>
