// M1-A10 helper: scan the repository files (tracked + untracked, excluding .gitignored) and the
// built client bundle (.output/public) for privileged keys and credential material.
//
//   npm run check:secrets          (run after `npm run build` to include the client bundle)
//
// Exit code 1 when a finding exists.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { getLocalSupabase, loadDotEnv } from './lib/local-supabase'

const root = process.cwd()
const findings: string[] = []

function decodeJwtRole(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { role?: unknown }
    return typeof payload.role === 'string' ? payload.role : null
  }
  catch {
    return null
  }
}

// Exact values that must never appear (local privileged key, local demo password).
const exactSecrets: { label: string, value: string }[] = []
try {
  const local = getLocalSupabase()
  exactSecrets.push({ label: 'local Supabase secret key', value: local.secretKey })
}
catch {
  console.warn('warning: local Supabase not running; exact local-secret matching skipped')
}
loadDotEnv()
for (const name of ['DEMO_STAFF_PASSWORD', 'NUXT_CLINICAL_WRITER_URL', 'NUXT_OPENAI_API_KEY', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN']) {
  const value = process.env[name]
  if (value && !value.startsWith('<')) exactSecrets.push({ label: name, value })
}

const patterns: { label: string, regex: RegExp }[] = [
  { label: 'Supabase secret key (sb_secret_)', regex: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { label: 'private key block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'service key env assignment', regex: /^\s*(NUXT_SUPABASE_SECRET_KEY|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SERVICE_KEY)\s*=\s*[^\s<#]/m },
  { label: 'AWS access key id', regex: /AKIA[0-9A-Z]{16}/ },
  { label: 'OpenAI/Anthropic style API key', regex: /\b(sk-[A-Za-z0-9]{20,}|sk-(?:proj|ant)-[A-Za-z0-9_-]{20,})\b/ },
]
const jwtRegex = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g

function scanText(label: string, text: string) {
  for (const { label: what, regex } of patterns) {
    if (regex.test(text)) findings.push(`${label}: ${what}`)
  }
  for (const match of text.matchAll(jwtRegex)) {
    const role = decodeJwtRole(match[0])
    if (role === 'service_role' || role === 'supabase_admin') findings.push(`${label}: JWT with role=${role}`)
  }
  for (const { label: what, value } of exactSecrets) {
    if (value && text.includes(value)) findings.push(`${label}: contains ${what}`)
  }
}

const SKIP_FILES = new Set(['package-lock.json'])
const repoFiles = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter(file => !SKIP_FILES.has(file) && existsSync(file) && !/\.(pdf|png|jpe?g|ico|woff2?)$/i.test(file))
for (const file of repoFiles) {
  scanText(file, readFileSync(file, 'utf8'))
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const bundleDir = resolve(root, '.output/public')
let bundleFiles = 0
if (existsSync(bundleDir)) {
  for (const file of walk(bundleDir).filter(f => /\.(js|mjs|json|html|css|map)$/.test(f))) {
    bundleFiles++
    scanText(`client bundle ${relative(root, file)}`, readFileSync(file, 'utf8'))
  }
}
else {
  console.warn('warning: .output/public not found; run `npm run build` to include the client bundle')
}

// The server bundle should not contain the privileged key either (it is never configured).
const serverDir = resolve(root, '.output/server')
if (existsSync(serverDir)) {
  for (const file of walk(serverDir).filter(f => /\.(m?js|json)$/.test(f) && !f.includes('node_modules'))) {
    const text = readFileSync(file, 'utf8')
    for (const { label: what, value } of exactSecrets) {
      if (value && text.includes(value)) findings.push(`server bundle ${relative(root, file)}: contains ${what}`)
    }
  }
}

console.log(`Scanned ${repoFiles.length} repository files and ${bundleFiles} client bundle files.`)
if (findings.length > 0) {
  console.error(`FOUND ${findings.length} potential secret exposure(s):`)
  for (const finding of findings) console.error(`  - ${finding}`)
  process.exit(1)
}
console.log('No secrets or privileged keys found.')
