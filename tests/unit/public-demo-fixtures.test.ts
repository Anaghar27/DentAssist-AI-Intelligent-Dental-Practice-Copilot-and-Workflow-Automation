import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoFixtures, demoStorage } from '../../server/providers/demo-fixtures'
import { sha256 } from '../../server/services/source-validation'

const id = '42000000-0000-4000-8000-000000000001'
const clinical = `clinical/${id}.txt`
const insurance = `insurance/${id}.pdf`
const version = (fixture: { checksum: string }) => `fixture-${fixture.checksum}`
const files = {
  'assets:demo-clinical': 'data/synthetic-transcripts',
  'assets:demo-insurance': 'data/synthetic-insurance',
  'assets:demo-bennett': 'data/demo',
} as Record<string, string>

afterEach(() => vi.unstubAllGlobals())

describe('public demo asset version binding', () => {
  it('reads all four exact versions and signs only recognized keys and versions', async () => {
    vi.stubGlobal('useStorage', (base: string) => ({ getItemRaw: (name: string) => readFileSync(`${files[base]}/${name}`) }))
    for (const pair of Object.values(demoFixtures)) {
      for (const [key, fixture] of [[clinical, pair.clinical], [insurance, pair.insurance]] as const) {
        const hash = version(fixture)
        const bytes = await demoStorage.read(key, hash)
        expect(bytes.byteLength).toBe(fixture.sizeBytes)
        expect(sha256(bytes)).toBe(fixture.checksum)
        expect(await demoStorage.signDownload(key, hash)).toBe(`/api/demo/source/${id}`)
      }
    }
    const hash = version(demoFixtures.bennett.clinical)
    await expect(demoStorage.read(insurance, hash)).rejects.toMatchObject({ status: 404 })
    await expect(demoStorage.head(`clinical/${id}.pdf`, hash)).rejects.toMatchObject({ status: 404 })
    await expect(demoStorage.head(clinical, 'fixture-unknown')).rejects.toMatchObject({ status: 404 })
    await expect(demoStorage.signUpload({ key: clinical, checksum: 'x', sizeBytes: 1 })).rejects.toMatchObject({ status: 403 })
  })

  it('fails closed for missing, truncated and equal-length tampered assets', async () => {
    const hash = version(demoFixtures.bennett.clinical)
    const bytes = readFileSync('data/demo/bennett-consultation.txt')
    const tampered = Buffer.from(bytes)
    tampered[20] = tampered[20]! ^ 1
    for (const value of [null, bytes.subarray(1), tampered]) {
      vi.stubGlobal('useStorage', () => ({ getItemRaw: () => value }))
      await expect(demoStorage.read(clinical, hash)).rejects.toMatchObject({ status: 404 })
    }
  })
})
