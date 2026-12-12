import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockClinicalProvider } from '../server/providers/clinical-ai'
import { groundDraft } from '../server/services/soap'

const dir = 'data/synthetic-transcripts'
const provider = createMockClinicalProvider()
const names = readdirSync(dir).filter(name => name.endsWith('.txt')).sort()
assert.ok(names.length >= 10 && names.length <= 20)
let passed = 0
for (const name of names) {
  try {
    const text = readFileSync(join(dir, name), 'utf8')
    const expected = JSON.parse(readFileSync(join(dir, name.replace(/\.txt$/, '.expected.json')), 'utf8'))
    const { raw } = await provider.extract(text, AbortSignal.timeout(5000))
    const { note, evidence, warnings } = groundDraft(raw, text)
    const { evidence: expectedEvidence, requiredWarningCodes, ...expectedNote } = expected
    const { missingInformation, ...actual } = note
    assert.deepEqual(actual, expectedNote)
    assert.deepEqual(Object.fromEntries(evidence.map(item => [item.field, item.quote])), expectedEvidence)
    for (const item of evidence) assert.equal(text.slice(item.start, item.end), item.quote)
    for (const code of requiredWarningCodes) assert.ok(warnings.some(warning => warning.code === code), code)
    if (note.assessment === null) assert.ok(missingInformation.includes('Assessment not stated'))
    passed++
    console.log(`PASS ${name}`)
  }
  catch (error) {
    console.error(`FAIL ${name}`, error instanceof Error ? error.message : 'Unknown evaluation error')
  }
}
console.log(`Mock clinical fixture evaluation: ${passed}/${names.length} passed.`)
if (passed !== names.length) process.exitCode = 1
