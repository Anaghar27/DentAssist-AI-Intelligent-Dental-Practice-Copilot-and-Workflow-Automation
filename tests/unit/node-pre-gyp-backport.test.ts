import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it, vi } from 'vitest'

type NativeCommand = (
  gyp: { package_json: { name: string, version: string }, opts: object },
  args: string[],
  done: (error?: Error) => void,
) => void

it('packages a fixture and installs it from a file, an HTTP stream and an authenticated S3 response', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dentassist-node-pre-gyp-'))
  const fixture = 'synthetic-addon-bytes'
  const localSource = join(root, 'binary')
  const tarball = join(root, 'binary.tar.gz')
  let archiveBytes: Buffer | undefined
  const server = createServer((req, res) => {
    if (req.url === '/private') res.writeHead(403).end()
    else res.writeHead(200).end(archiveBytes)
  })
  const require = createRequire(import.meta.url)
  const tracer = createRequire(require.resolve('@vercel/nft'))
  const binary = createRequire(tracer.resolve('@mapbox/node-pre-gyp'))
  const versioning = binary('./util/versioning.js')
  const aws = binary('./util/s3_setup.js')
  const pack = binary('./package.js') as NativeCommand
  const install = binary('./install.js') as NativeCommand
  const gyp = { package_json: { name: 'synthetic-addon', version: '1.0.0' }, opts: {} }
  const run = (command: NativeCommand) => new Promise<void>((resolve, reject) => {
    command(gyp, [], error => error ? reject(error) : resolve())
  })

  try {
    expect(binary('../package.json').version).toBe('2.0.3-dentassist.1')
    expect(binary('tar/package.json').version).toBe('8.1.8')
    await mkdir(localSource)
    await writeFile(join(localSource, 'fixture.node'), fixture)
    const evaluate = vi.spyOn(versioning, 'evaluate').mockReturnValue({
      module_path: localSource, module_name: 'fixture', staged_tarball: tarball,
    })
    await run(pack)
    archiveBytes = await readFile(tarball)
    expect(archiveBytes.length).toBeGreaterThan(0)

    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server address unavailable')
    const origin = `http://127.0.0.1:${address.port}`
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'synthetic-test-id')
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'synthetic-test-secret')
    vi.spyOn(aws, 'detect').mockReturnValue({ prefix: '/', bucket: 'synthetic-bucket' })
    const getObject = vi.fn((_request, callback) => callback(null, { Body: archiveBytes }))
    vi.spyOn(aws, 'get_s3').mockReturnValue({ getObject })

    for (const [label, hosted] of [
      ['local', pathToFileURL(tarball).href], ['http', `${origin}/fixture`], ['private', `${origin}/private`],
    ] as const) {
      const dest = join(root, label)
      evaluate.mockReturnValue({
        module_path: dest, module_name: 'fixture', hosted_tarball: hosted, package_name: 'fixture.tar.gz',
      })
      await run(install)
      expect(await readFile(join(dest, 'fixture.node'), 'utf8')).toBe(fixture)
    }
    expect(getObject).toHaveBeenCalledOnce()
  }
  finally {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
