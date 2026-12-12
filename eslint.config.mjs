// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: ['shared/types/database.ts', 'supabase/**', 'docs/**'],
})
