import { sha256 } from '../services/source-validation'
import { forbidden, notFound } from '../utils/errors'
import { storageFormat, type StorageProvider } from './storage'

export const demoFixtures = {
  clinical: { filename: 'clinical-001.txt', sizeBytes: 182, checksum: '73c5bc8ca94c3da4867d0857e68a15316c9b91b22c6d53b8db68a97110bd615a' },
  insurance: { filename: 'cedar.pdf', sizeBytes: 1411, checksum: '740342dc9e0a9a6e6a468d8f873b6e150fc9f91b4e0ecea3fd7a73d2fd163a5d' },
} as const

function fixtureFor(key: string) {
  return demoFixtures[key.startsWith('insurance/') ? 'insurance' : 'clinical']
}

export function demoSourceVersion(key: string) {
  return `fixture-${fixtureFor(key).checksum}`
}

export const demoStorage: StorageProvider = {
  // Existing persisted mock mode identifies non-S3 provenance. These assets require no
  // mutable object store or per-instance state.
  mode: 'mock',
  async signUpload() { throw forbidden() },
  async put() { throw forbidden() },
  async head(key, version) {
    if (version !== demoSourceVersion(key)) throw notFound()
    return { size: fixtureFor(key).sizeBytes, mime: storageFormat(key).mime, version }
  },
  async read(key, version) {
    if (version !== demoSourceVersion(key)) throw notFound()
    const category = key.startsWith('insurance/') ? 'insurance' : 'clinical'
    const fixture = fixtureFor(key)
    const content = await useStorage(`assets:demo-${category}`).getItemRaw(fixture.filename)
    if (!(content instanceof Uint8Array) && typeof content !== 'string') throw notFound()
    const bytes = typeof content === 'string' ? Buffer.from(content) : content
    if (bytes.length !== fixture.sizeBytes || sha256(bytes) !== fixture.checksum) throw notFound()
    return bytes
  },
  async signDownload(key, version) {
    const matching = /^(?:insurance|clinical)\/([a-f0-9-]{36})\.(?:txt|pdf)$/.exec(key)
    if (!matching || version !== demoSourceVersion(key)) throw notFound()
    return `/api/demo/source/${matching[1]}`
  },
}
