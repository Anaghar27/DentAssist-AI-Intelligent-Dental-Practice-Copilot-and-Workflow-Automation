import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const upstreamIntegrity = 'sha512-uwPAhccfFJlsfCxMYTwOdVfOz3xqyj8xYL3zJj8f0pb30tLohnnFPhLuqp4/qoEz8sNxe4SESZedcBojRefIzg=='
const vendor = fileURLToPath(new URL('../vendor/', import.meta.url))
const filename = 'mapbox-node-pre-gyp-2.0.3-dentassist.1.tgz'
const upstream = process.argv[2]

function integrity(file) {
  return `sha512-${createHash('sha512').update(readFileSync(file)).digest('base64')}`
}

if (!upstream) throw new Error('Pass the npm registry archive for @mapbox/node-pre-gyp@2.0.3.')
if (integrity(upstream) !== upstreamIntegrity) throw new Error('The upstream package integrity does not match.')

const work = mkdtempSync(join(tmpdir(), 'dentassist-backport-'))
// npm pack includes extracted file modes in the archive. Use the upstream
// packaging umask inside the already private work directory.
const previousMask = process.umask(0o022)
try {
  execFileSync('tar', ['-xzf', resolve(upstream), '-C', work])
  const cwd = join(work, 'package')
  execFileSync('patch', ['-p1', '-i', join(vendor, 'node-pre-gyp-tar8.patch')], { cwd })
  execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--cache', join(work, 'npm-cache'), '--pack-destination', work], { cwd })
  if (integrity(join(work, filename)) !== integrity(join(vendor, filename))) {
    throw new Error('The rebuilt backport differs from the vendored archive.')
  }
  console.log('PASS: the vendored package matches the reviewed patch applied to the verified upstream archive.')
}
finally {
  process.umask(previousMask)
  rmSync(work, { recursive: true, force: true })
}
