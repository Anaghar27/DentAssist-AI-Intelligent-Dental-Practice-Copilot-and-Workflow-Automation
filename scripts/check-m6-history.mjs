import { execFileSync, spawnSync } from 'node:child_process'

const revisions = execFileSync('git', ['rev-list', '--all'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
const patterns = [
  '^-----BEGIN [A-Z ]*PRIVATE KEY-----',
  'AKIA[0-9A-Z]{16}',
  'sb_secret_[A-Za-z0-9_-]{20,}',
  'sk-(proj-|ant-)?[A-Za-z0-9_-]{30,}',
]
if (!revisions.length) throw new Error('No local Git history available')
let findings = 0
for (const revision of revisions) {
  const result = spawnSync('git', ['grep', '-IlE', '-e', patterns.join('|'), revision, '--', '.', ':!package-lock.json'], { encoding: 'utf8' })
  if (result.error || (result.status !== 0 && result.status !== 1)) throw new Error('Git history scan failed')
  if (!result.stdout) continue
  for (const file of result.stdout.trim().split('\n')) {
    findings++
    console.log('Potential credential pattern in ' + file)
  }
}
console.log(JSON.stringify({ reachableRevisions: revisions.length, findings }))
if (findings) process.exitCode = 1
