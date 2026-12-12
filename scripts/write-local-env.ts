// Writes ./.env (gitignored) for LOCAL development from `supabase status`.
// Update only the local public Supabase settings and demo password. Preserve other settings.
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getLocalSupabase } from './lib/local-supabase'

const path = resolve(process.cwd(), '.env')
const existing = existsSync(path) ? readFileSync(path, 'utf8') : ''
const existingPassword = /^DEMO_STAFF_PASSWORD=(.+)$/m.exec(existing)?.[1]?.trim()
const password
  = existingPassword && !existingPassword.startsWith('<') && existingPassword.length >= 12
    ? existingPassword
    : `Demo-${randomBytes(12).toString('base64url')}`

const local = getLocalSupabase()
const settings = {
  NUXT_PUBLIC_SUPABASE_URL: local.apiUrl,
  NUXT_PUBLIC_SUPABASE_KEY: local.publishableKey,
  DEMO_STAFF_PASSWORD: password,
}
let content = existing || '# Local DentAssist environment. Do not commit.\n'
for (const [name, value] of Object.entries(settings)) {
  const assignment = new RegExp(`^(?:export[ \\t]+)?${name}[ \\t]*=.*$`, 'gm')
  const line = `${name}=${value}`
  content = assignment.test(content)
    ? content.replace(assignment, () => line)
    : `${content.trimEnd()}\n${line}\n`
}
const heading = '# Clinical provider setup'
if (!content.includes(heading)) {
  const template = readFileSync(resolve(process.cwd(), '.env.example'), 'utf8')
  const start = template.indexOf(heading)
  if (start >= 0) {
    const comments = template.slice(start).split('\n').filter(line => line.startsWith('#')).join('\n')
    content = `${content.trimEnd()}\n\n${comments}\n`
  }
}
writeFileSync(path, content, { mode: 0o600 })
chmodSync(path, 0o600)
console.log(`Updated ${path} (public URL, publishable key, ${existingPassword === password ? 'existing' : 'new'} demo password).`)
