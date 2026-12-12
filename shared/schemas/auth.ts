import { z } from 'zod'

export const loginFormSchema = z.object({
  email: z.email('Enter a valid email address').max(254),
  password: z.string().min(1, 'Enter your password').max(256),
})

export type LoginForm = z.infer<typeof loginFormSchema>
