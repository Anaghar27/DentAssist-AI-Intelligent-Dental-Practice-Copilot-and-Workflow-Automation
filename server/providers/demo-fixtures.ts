import { sha256 } from '../services/source-validation'
import { forbidden, notFound } from '../utils/errors'
import { storageFormat, type StorageProvider } from './storage'

type Category = 'clinical' | 'insurance'
type DemoFixture = { filename: string, sizeBytes: number, checksum: string }

export const demoFixtures = {
  legacy: {
    clinical: { filename: 'clinical-001.txt', sizeBytes: 182, checksum: '73c5bc8ca94c3da4867d0857e68a15316c9b91b22c6d53b8db68a97110bd615a' },
    insurance: { filename: 'cedar.pdf', sizeBytes: 1411, checksum: '740342dc9e0a9a6e6a468d8f873b6e150fc9f91b4e0ecea3fd7a73d2fd163a5d' },
  },
  bennett: {
    clinical: { filename: 'bennett-consultation.txt', sizeBytes: 1343, checksum: 'aac67ff1186c2cfb5961c8c8a69f3e5393db4ad89e10063ad5f4ddf6a645758d' },
    insurance: { filename: 'cedar-harbor-benefits.pdf', sizeBytes: 4162, checksum: '921eb83d3b3ac8b4e8e6f8d9c1dabee16775930803851915f52a6735cbe5dcfb' },
  },
} as const

function fixtureSource(key: string, version: string | undefined) {
  const match = /^(clinical|insurance)\/([a-f0-9-]{36})\.(txt|pdf)$/.exec(key)
  if (!match || match[3] !== (match[1] === 'clinical' ? 'txt' : 'pdf')) throw notFound()
  const category = match[1] as Category
  for (const name of ['legacy', 'bennett'] as const) {
    const fixture = demoFixtures[name][category]
    if (version === `fixture-${fixture.checksum}`) {
      return { fixture, assetBase: name === 'bennett' ? 'demo-bennett' : `demo-${category}`, id: match[2] }
    }
  }
  throw notFound()
}

export async function readDemoFixture(assetBase: string, fixture: DemoFixture) {
  const content = await useStorage(`assets:${assetBase}`).getItemRaw(fixture.filename)
  if (!(content instanceof Uint8Array) && typeof content !== 'string') throw notFound()
  const bytes = typeof content === 'string' ? Buffer.from(content) : content
  if (bytes.length !== fixture.sizeBytes || sha256(bytes) !== fixture.checksum) throw notFound()
  return bytes
}

export const demoStorage: StorageProvider = {
  mode: 'mock',
  async signUpload() { throw forbidden() },
  async put() { throw forbidden() },
  async head(key, version) {
    const { fixture } = fixtureSource(key, version)
    return { size: fixture.sizeBytes, mime: storageFormat(key).mime, version: `fixture-${fixture.checksum}` }
  },
  async read(key, version) {
    const { fixture, assetBase } = fixtureSource(key, version)
    return await readDemoFixture(assetBase, fixture)
  },
  async signDownload(key, version) {
    return `/api/demo/source/${fixtureSource(key, version).id}`
  },
}
