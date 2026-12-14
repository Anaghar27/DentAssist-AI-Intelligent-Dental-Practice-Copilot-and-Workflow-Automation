import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from 'pg'
import { deploymentVersions } from '../shared/deployment-targets'
import { EMBEDDING_MODEL, OPENAI_SPACE } from '../server/services/knowledge-core'
import { DEMO_PATIENTS, DEMO_STAFF } from './lib/demo-data'
import { provisionLocalWriter } from './lib/local-clinical-writer'
import { assertLoopbackUrl, getLocalSupabase, loadDotEnv } from './lib/local-supabase'

async function query<T>(url: string, sql: string) {
  assertLoopbackUrl(url)
  const connection = new Client({ connectionString: url, connectionTimeoutMillis: 3000 })
  try {
    await connection.connect()
    return (await connection.query(sql)).rows as T[]
  }
  finally {
    await connection.end()
  }
}

async function serve(env: NodeJS.ProcessEnv, port: string) {
  const child = spawn('node_modules/.bin/nuxt', ['dev', '--host', '127.0.0.1', '--port', port, '--dotenv', '/dev/null'], {
    env, stdio: 'inherit',
  })
  const finish = () => child.kill('SIGTERM')
  process.once('SIGINT', finish)
  process.once('SIGTERM', finish)
  try {
    await new Promise<void>((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', (status, signal) => status === 0 || signal ? resolve() : reject(new Error('Nuxt did not start cleanly.')))
    })
  }
  finally {
    process.removeListener('SIGINT', finish)
    process.removeListener('SIGTERM', finish)
  }
}

async function publicPreview() {
  const directory = mkdtempSync(join(tmpdir(), 'dentassist-interview-public-'))
  const stack = directory.split('/').at(-1)!.toLowerCase()
  const db = join(directory, 'supabase')
  mkdirSync(db)
  cpSync('supabase/migrations', join(db, 'migrations'), { recursive: true })
  const config = readFileSync('supabase/config.jsonc', 'utf8')
    .replace(/"project_id": "[^"]+"/, '"project_id": "' + stack + '"')
    .replace(/\b543(2\d)\b/g, (_port, suffix) => String(59500 + Number(suffix)))
    .replace('"enable_signup": false', '"enable_signup": true')
    .replace('"enable_anonymous_sign_ins": false', '"enable_anonymous_sign_ins": true')
  writeFileSync(join(db, 'config.jsonc'), config)
  // Start with a clean environment so the staff credential file stays outside the preview.
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, DENTASSIST_LOCAL_SUPABASE_WORKDIR: directory }
  try {
    execFileSync('supabase', ['start', '--workdir', directory], { env, stdio: ['ignore', 'ignore', 'inherit'] })
    const status = JSON.parse(execFileSync('supabase', ['status', '--workdir', directory, '-o', 'json'], {
      env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    })) as { DB_URL: string, API_URL: string, PUBLISHABLE_KEY: string }
    assertLoopbackUrl(status.API_URL)
    if (new URL(status.DB_URL).port !== '59522') throw new Error('Unexpected preview database port.')
    if (!status.PUBLISHABLE_KEY) throw new Error('Preview publishable key is unavailable.')
    const writer = await provisionLocalWriter('dentassist_m2_interview_public', status.DB_URL)
    await query(status.DB_URL, 'update private.demo_control set enabled = true')
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/ingest-knowledge.ts', '--apply',
      ...['oral-hygiene', 'tooth-decay', 'gum-disease', 'dry-mouth', 'fluoride', 'dental-sealants', 'diabetes', 'oral-cancer']
        .flatMap(source => ['--source', source])], { env, stdio: 'inherit' })
    await query(status.DB_URL, readFileSync('docs/deployment/sql/demo-library.sql', 'utf8'))
    console.log('Public mock preview at http://127.0.0.1:3090/demo.')
    await serve({
      ...env, NUXT_PUBLIC_SUPABASE_URL: status.API_URL, NUXT_PUBLIC_SUPABASE_KEY: status.PUBLISHABLE_KEY,
      NUXT_CLINICAL_WRITER_URL: writer, NUXT_PUBLIC_DEMO_ENABLED: 'true', NUXT_INFERENCE_DISABLED: 'true',
      NUXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    }, '3090')
  }
  finally {
    execFileSync('supabase', ['stop', '--workdir', directory, '--project-id', stack, '--no-backup'], { env, stdio: 'ignore' })
    rmSync(directory, { recursive: true, force: true })
  }
}

async function main() {
  const mode = process.argv[2]
  if (mode === 'public') return await publicPreview()
  if (mode !== 'mock' && mode !== 'live' && mode !== 'check') throw new Error('Select mock, live, public, or check.')
  loadDotEnv()
  const local = getLocalSupabase()
  const writer = process.env.NUXT_CLINICAL_WRITER_URL
  if (!writer || !local.databaseUrl || new URL(writer).port !== new URL(local.databaseUrl).port) {
    throw new Error('Configure the restricted writer for the matching local Docker database.')
  }
  const writerRole = await query<{ member: boolean }>(writer,
    'select pg_has_role(current_user,\'dentassist_clinical_writer\',\'member\') as member')
  if (!writerRole[0]?.member) throw new Error('Local writer role is unavailable.')
  const history = await query<{ version: string }>(local.databaseUrl, 'select version from supabase_migrations.schema_migrations order by version')
  if (history.map(row => row.version).join() !== deploymentVersions.demo.join()) {
    throw new Error('Apply pending migrations to the local interview stack before starting.')
  }
  const env: NodeJS.ProcessEnv = {
    ...process.env, NUXT_PUBLIC_SUPABASE_URL: local.apiUrl, NUXT_PUBLIC_SUPABASE_KEY: local.publishableKey,
    NUXT_PUBLIC_DEMO_ENABLED: 'false', NUXT_DEMO_LIVE_INFERENCE: 'false', NUXT_DEMO_OPENAI_API_KEY: '',
    NUXT_AI_PROVIDER_MODE: mode === 'mock' ? 'mock' : 'openai',
    NUXT_INSURANCE_PROVIDER_MODE: mode === 'mock' ? 'mock' : 'openai',
    NUXT_KNOWLEDGE_PROVIDER_MODE: mode === 'mock' ? 'mock' : 'openai',
    NUXT_STORAGE_PROVIDER_MODE: mode === 'mock' ? 'mock' : 's3',
    NUXT_INFERENCE_DISABLED: mode === 'mock' ? 'true' : 'false',
    NUXT_OPENAI_EMBEDDING_MODEL: EMBEDDING_MODEL,
    NUXT_OPENAI_KNOWLEDGE_MODEL: process.env.NUXT_OPENAI_KNOWLEDGE_MODEL || process.env.NUXT_OPENAI_CLINICAL_MODEL,
    NUXT_TRUSTED_WEB_ORIGIN: '',
  }
  if (mode === 'mock') return await serve(env, '3000')
  if (!env.NUXT_OPENAI_API_KEY || !env.NUXT_OPENAI_CLINICAL_MODEL || !env.NUXT_AWS_REGION
    || !env.NUXT_AWS_S3_BUCKET || !env.NUXT_AWS_S3_PREFIX) {
    throw new Error('Complete the existing private OpenAI and S3 settings before starting live mode.')
  }
  if (mode === 'live') return await serve(env, '3000')

  const patients = await query<{ patient_code: string, display_name: string }>(local.databaseUrl,
    'select patient_code, display_name from public.patients order by patient_code')
  const staff = await query<{ email: string, role: string }>(local.databaseUrl,
    'select u.email, p.role from auth.users u join public.profiles p on p.id=u.id where p.is_active')
  const corpus = await query<{ count: number }>(local.databaseUrl, `select count(distinct s.logical_key)::int as count
    from public.knowledge_sources s join public.knowledge_chunks c on c.source_id=s.id
    where s.is_active and s.embedding_space='${OPENAI_SPACE}' and c.embedding_model=s.embedding_space and c.embedding is not null`)
  const catalog = patients.length === DEMO_PATIENTS.length && DEMO_PATIENTS.every(fixture =>
    patients.some(patient => patient.patient_code === fixture.patientCode && patient.display_name === fixture.displayName))
  const accounts = DEMO_STAFF.filter(item => item.isActive).every(item => staff.some(row => row.email === item.email && row.role === item.role))
  const profiles = env.AWS_PROFILE ? execFileSync('aws', ['configure', 'list-profiles'], { encoding: 'utf8' }).split(/\s+/) : []
  const aws = Boolean((env.AWS_PROFILE && profiles.includes(env.AWS_PROFILE)) || (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY))
  console.log(JSON.stringify({ localDocker: true, restrictedWriter: true, migrations: history.length, patients: patients.length,
    approvedPatientCatalog: catalog, syntheticStaffAccounts: accounts, liveVectorSources: corpus[0]?.count,
    awsCredentialConfiguration: aws, openAiConfiguration: true, paidProviderCalls: 0 }))
  if (!catalog || !accounts || !aws || corpus[0]?.count !== 10) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && !(error instanceof AggregateError) && !('code' in error)
    ? error.message.split('\n')[0]
    : 'Interview startup or health check failed. Check local Docker, the restricted writer, and private configuration.')
  process.exitCode = 1
})
