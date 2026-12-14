import { validateHostedConfig } from '../utils/hosted-config'

let validated = false

export default defineEventHandler((event) => {
  if (process.env.VERCEL !== '1' || validated) return
  try {
    validateHostedConfig(useRuntimeConfig(event), process.env)
    validated = true
  }
  catch (error) {
    if (error instanceof Error && error.message.startsWith('Hosted configuration rejected:')) {
      console.error(error.message)
    }
    throw createError({ statusCode: 503, statusMessage: 'Application configuration unavailable' })
  }
})
