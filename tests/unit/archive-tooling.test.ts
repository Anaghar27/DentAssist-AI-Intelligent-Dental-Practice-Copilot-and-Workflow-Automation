import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

it('keeps Archiver glob traversal and excludes working with the patched readdir-glob', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dentassist-archive-'))
  try {
    await mkdir(join(root, 'nested'))
    await Promise.all(['index.txt', '.hidden.txt', 'nested/fixture.txt', 'nested/ignored.txt', 'nested/other.json']
      .map(file => writeFile(join(root, file), 'synthetic fixture')))
    const require = createRequire(import.meta.url)
    const nitro = createRequire(require.resolve('nitropack/package.json'))
    const { ZipArchive } = await import(pathToFileURL(nitro.resolve('archiver')).href)
    const archive = new ZipArchive()
    const entries: string[] = []
    archive.on('entry', (entry: { name: string }) => entries.push(entry.name))
    archive.resume()
    const finished = once(archive, 'end')
    archive.glob('**/*.txt', { cwd: root, ignore: ['**/ignored.txt'] })
    await Promise.all([finished, archive.finalize()])
    expect(entries.sort()).toEqual(['index.txt', 'nested/fixture.txt'])
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})
