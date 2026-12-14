import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, parse, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deploymentRefs, deploymentVersions } from '../shared/deployment-targets'

export function checkHostedHistory(target: 'staff' | 'demo', projectRef: string, versions: unknown) {
  const expected = deploymentVersions[target]
  if (projectRef !== deploymentRefs[target] || !Array.isArray(versions) || versions.length !== expected.length
    || expected.some((version, index) => versions[index] !== version)) {
    throw new Error('Project identity or ordered migration history differs from approval.')
  }
}

const files = [
  ['demo-clinical', 'data/synthetic-transcripts/clinical-001.txt', 182, '73c5bc8ca94c3da4867d0857e68a15316c9b91b22c6d53b8db68a97110bd615a'],
  ['demo-insurance', 'data/synthetic-insurance/cedar.pdf', 1411, '740342dc9e0a9a6e6a468d8f873b6e150fc9f91b4e0ecea3fd7a73d2fd163a5d'],
  ['demo-bennett', 'data/demo/bennett-consultation.txt', 1343, 'aac67ff1186c2cfb5961c8c8a69f3e5393db4ad89e10063ad5f4ddf6a645758d'],
  ['demo-bennett', 'data/demo/cedar-harbor-benefits.pdf', 4162, '921eb83d3b3ac8b4e8e6f8d9c1dabee16775930803851915f52a6735cbe5dcfb'],
] as const
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

export async function checkPackagedFixtures(chunkDirectory: string) {
  const manifest = readFileSync(join(chunkDirectory, 'nitro/nitro.mjs'), 'utf8')
  for (const [prefix, source, size, checksum] of files) {
    const { name, base } = parse(source)
    const asset = readdirSync(join(chunkDirectory, 'raw')).find(file => file === `${name}.mjs`)
    if (!asset || !manifest.includes(`${prefix}:${base}`)) throw new Error(`Missing packaged fixture ${base}.`)
    const { default: raw } = await import(pathToFileURL(resolve(chunkDirectory, 'raw', asset)).href)
    const bytes = Buffer.from(raw)
    if (bytes.length !== size || digest(bytes) !== checksum || !bytes.equals(readFileSync(source))) {
      throw new Error(`Packaged fixture bytes differ for ${base}.`)
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, target, evidencePath] = process.argv.slice(2)
  if (mode === 'history' && (target === 'staff' || target === 'demo') && evidencePath) {
    const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'))
    checkHostedHistory(target, evidence.projectRef, evidence.versions)
    console.log('Target and migration history match the approved release ledger.')
  }
  else if (mode === 'assets') {
    await checkPackagedFixtures('.output/server/chunks')
    await checkPackagedFixtures('.vercel/output/functions/__fallback.func/chunks')
    console.log('Both artifacts contain all four approved fixture versions.')
  }
  else {
    throw new Error('Usage: verify-release.ts assets | history <staff|demo> <verified-evidence.json>')
  }
}
