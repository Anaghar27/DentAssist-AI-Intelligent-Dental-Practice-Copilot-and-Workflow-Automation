import { deepStrictEqual } from 'node:assert'
import { readFileSync } from 'node:fs'
import { MAX_PDF_BYTES } from '../shared/schemas/clinical'
import { createMockInsuranceProvider } from '../server/providers/insurance-ai'
import { groundInsurance } from '../server/services/insurance-grounding'
import { parseInsurancePdf } from '../server/services/insurance-pdf'
import { ApiError } from '../server/utils/errors'

const directory = new URL('../data/synthetic-insurance/', import.meta.url)
const fixtures = JSON.parse(readFileSync(new URL('expected.json', directory), 'utf8')) as Record<string, {
  values: Record<string, unknown>
  warnings?: string[]
  conflicts?: string[]
  evidencePages?: Record<string, number>
}>
const negatives = {
  'malformed': 'INVALID_SOURCE', 'image-only': 'INVALID_SOURCE', 'encrypted': 'INVALID_SOURCE',
  'encrypted-empty-password': 'INVALID_SOURCE', 'excess-pages': 'PAYLOAD_TOO_LARGE', 'excess-text': 'PAYLOAD_TOO_LARGE',
  'oversized': 'PAYLOAD_TOO_LARGE',
}
const provider = createMockInsuranceProvider()
const counts = { documents: 0, exact: 0, fields: 0, correctNull: 0, nulls: 0, unsupportedNonNull: 0, evidence: 0, validEvidence: 0, conflicts: 0, rejected: 0 }
const failures: string[] = []

for (const [name, expected] of Object.entries(fixtures)) {
  const pages = await parseInsurancePdf(readFileSync(new URL(`${name}.pdf`, directory)))
  const proposal = await provider.extract(pages, new AbortController().signal)
  const { draft, evidence, warnings } = groundInsurance(proposal.raw, pages)
  counts.documents++
  const baseline = failures.length
  const { schemaVersion: _schema, parserVersion: _parser, normalizationVersion: _normalization, missingFields, ...values } = draft
  const allValues = Object.entries(values).flatMap<readonly [string, unknown]>(([group, value]) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).map(([field, item]) => [`${group}.${field}`, item] as const)
    : [[group, value] as const])
  for (const [path, value] of allValues) {
    const target = expected.values[path] ?? null
    counts.fields++
    if (target === null) {
      counts.nulls++
      if (value === null) counts.correctNull++
    }
    if (value !== null && target === null) counts.unsupportedNonNull++
    try {
      deepStrictEqual(value, target)
    }
    catch {
      failures.push(`${name}: incorrect value for ${path}`)
    }
    if (value !== null && !evidence[path]?.length) failures.push(`${name}: missing evidence for ${path}`)
    const shouldBeMissing = value === null && path !== 'otherPlanTypeLabel'
    if (missingFields.includes(path) !== shouldBeMissing) failures.push(`${name}: incorrect missing-field flag for ${path}`)
  }
  for (const entries of Object.values(evidence)) {
    for (const item of entries) {
      counts.evidence++
      const source = pages.find(page => page.page === item.page)?.text
      if (source?.slice(item.startOffset, item.endOffset) === item.quote) counts.validEvidence++
      else failures.push(`${name}: incorrect evidence offsets for ${item.fieldPath}`)
    }
  }
  for (const [path, page] of Object.entries(expected.evidencePages ?? {})) {
    if (!evidence[path]?.every(item => item.page === page)) failures.push(`${name}: incorrect page for ${path}`)
  }
  for (const field of expected.conflicts ?? []) {
    if (warnings.some(item => item.code === 'CONFLICT' && item.fieldPath === field) && (evidence[field]?.length ?? 0) >= 2) counts.conflicts++
    else failures.push(`${name}: missed source conflict for ${field}`)
  }
  if (expected.warnings && JSON.stringify(warnings.map(item => `${item.code}:${item.fieldPath}`).sort()) !== JSON.stringify([...expected.warnings].sort())) {
    failures.push(`${name}: warning mismatch`)
  }
  if (failures.length === baseline) counts.exact++
}
for (const [name, code] of Object.entries(negatives)) {
  try {
    const bytes = name === 'oversized' ? Buffer.alloc(MAX_PDF_BYTES + 1) : readFileSync(new URL(`${name}.pdf`, directory))
    await parseInsurancePdf(bytes)
    failures.push(`${name}: invalid PDF was accepted`)
  }
  catch (error) {
    if (error instanceof ApiError && error.code === code) counts.rejected++
    else failures.push(`${name}: incorrect rejection code`)
  }
}
console.log(JSON.stringify({ mode: 'mock', ...counts, negativeCases: Object.keys(negatives).length, failures }, null, 2))
if (failures.length) process.exitCode = 1
