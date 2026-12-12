import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { provisionLocalWriter } from './lib/local-clinical-writer'

const path = '.env'
if (!existsSync(path)) throw new Error('Run npm run env:local first.')
const url = await provisionLocalWriter('dentassist_m2_local')
const existing = readFileSync(path, 'utf8').replace(/^NUXT_CLINICAL_WRITER_URL=.*(?:\r?\n|$)/m, '').trimEnd()
writeFileSync(path, `${existing}\nNUXT_CLINICAL_WRITER_URL=${url}\n`, { mode: 0o600 })
chmodSync(path, 0o600)
console.log('Configured the restricted local clinical writer in .env.')
