import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { getLocalSupabase, loadDotEnv } from './lib/local-supabase'

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : entry.isFile() ? [join(dir, entry.name)] : [])
}

loadDotEnv()
const local = getLocalSupabase()
const restricted = [local.secretKey, process.env.NUXT_CLINICAL_WRITER_URL, process.env.DEMO_STAFF_PASSWORD].filter(Boolean) as string[]
const manifest = JSON.parse(readFileSync('data/knowledge-manifest.json', 'utf8')) as { audience: string, local_text_path: string }[]
const privateSentences = manifest.filter(row => row.audience === 'staff_only')
  .flatMap(row => readFileSync(row.local_text_path, 'utf8').trim().split(/(?<=\.)\s+/u))

for (const [root, web, entry] of [
  ['.output', '.output/public', '.output/server/index.mjs'],
  ['.vercel/output', '.vercel/output/static', '.vercel/output/functions/__fallback.func/index.mjs'],
] as const) {
  const all = files(root)
  assert.ok(all.every(file => !/(?:^|\/)\.env(?:\.|$)/u.test(file)))
  const textFiles = all.filter(file => /\.(?:js|mjs|cjs|json|css|html|map|txt)$/u.test(file))
  const client = textFiles.filter(file => file.startsWith(web + '/'))
  assert.ok(client.length > 0)
  for (const file of textFiles) {
    const text = readFileSync(file, 'utf8')
    assert.ok(restricted.every(secret => !text.includes(secret)), `Restricted value in ${file}`)
    if (file.startsWith(web + '/')) {
      assert.ok(privateSentences.every(sentence => !text.includes(sentence)), `Private corpus text in ${file}`)
    }
  }
  const digest = createHash('sha256').update(readFileSync(entry)).digest('hex')
  console.log(JSON.stringify({ artifact: root, textFiles: textFiles.length, client: client.length, entrySha256: digest }))
}

const functionDir = '.vercel/output/functions/__fallback.func'
const config = JSON.parse(readFileSync(join(functionDir, '.vc-config.json'), 'utf8'))
assert.equal(config.runtime, 'nodejs24.x')
assert.ok(existsSync(join(functionDir, 'node_modules/unpdf')))
assert.ok(!existsSync(join(functionDir, 'node_modules/tar')))
assert.ok(!existsSync(join(functionDir, 'node_modules/minimatch')))
process.env.NUXT_PUBLIC_SUPABASE_URL = local.apiUrl
process.env.NUXT_PUBLIC_SUPABASE_KEY = local.publishableKey
const entry = '../' + functionDir + '/index.mjs'
const { default: handler } = await import(entry)
const server = createServer(handler)
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
try {
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  for (const [path, expected] of [['/api/health', 200], ['/api/education', 200], ['/api/education/missing', 404], ['/api/knowledge/sources', 401], ['/api/dashboard/stats', 401]] as const) {
    const response: Response = await fetch(`http://127.0.0.1:${address.port}${path}`)
    assert.equal(response.status, expected)
    assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/u)
    console.log(JSON.stringify({ path, status: response.status }))
  }
  const oldVercel = process.env.VERCEL
  try {
    // The Vercel bundle must reject even health traffic on an invalid hosted configuration.
    process.env.VERCEL = '1'
    const unavailable = await fetch(`http://127.0.0.1:${address.port}/api/health`)
    assert.equal(unavailable.status, 503)
    assert.doesNotMatch(await unavailable.text(), /clinicalWriterUrl|sb_publishable_|Supabase identity/)
    console.log(JSON.stringify({ path: '/api/health', invalidHostedConfiguration: 503 }))
  }
  finally {
    if (oldVercel === undefined) delete process.env.VERCEL
    else process.env.VERCEL = oldVercel
  }
}
finally {
  server.close()
}
