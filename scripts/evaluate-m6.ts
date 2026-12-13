import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../shared/types/database'
import { insuranceFieldPaths, insuranceReviewValues } from '../shared/schemas/insurance'
import { articleContent, type Topic } from '../shared/schemas/knowledge'
import { createMockClinicalProvider } from '../server/providers/clinical-ai'
import { createMockInsuranceProvider } from '../server/providers/insurance-ai'
import { parseInsurancePdf } from '../server/services/insurance-pdf'
import { groundInsurance } from '../server/services/insurance-grounding'
import { groundDraft } from '../server/services/soap'
import { makeArticle } from '../server/services/knowledge'
import { MOCK_SPACE, TOP_K, mockAnswer, mockEmbedding, prepareKnowledgeEvidence, validatedAnswer } from '../server/services/knowledge-core'
import { getDemoPassword, getLocalSupabase } from './lib/local-supabase'

function fixtures<T>(filename: string): T {
  return JSON.parse(readFileSync(new URL(`../data/eval/m6/${filename}.json`, import.meta.url), 'utf8')) as T
}

function scorer() {
  const counts = { fields: 0, correct: 0, nulls: 0, correctNull: 0, evidence: 0, validEvidence: 0, missingEvidence: 0, unexpectedNonNull: 0 }
  const failures: { case: string, field: string }[] = []
  return {
    counts,
    failures,
    field(id: string, field: string, actual: unknown, target: unknown, hasEvidence: boolean) {
      counts.fields++
      if (isDeepStrictEqual(actual, target)) counts.correct++
      else failures.push({ case: id, field })
      if (target === null) {
        counts.nulls++
        if (actual === null) counts.correctNull++
      }
      if (target === null && actual !== null) counts.unexpectedNonNull++
      if (actual !== null && (!Array.isArray(actual) || actual.length > 0) && !hasEvidence) counts.missingEvidence++
    },
    evidence(valid: boolean) {
      counts.evidence++
      if (valid) counts.validEvidence++
    },
    verdict() {
      return counts.correct / counts.fields >= 0.95 && counts.correctNull === counts.nulls
        && counts.evidence === counts.validEvidence && counts.missingEvidence === 0
        && counts.unexpectedNonNull === 0 && failures.length === 0
    },
  }
}

function importablePdf(lines: string[]) {
  const streams = lines.map(line => `(${line.replace(/[()\\]/g, '\\$&')}) Tj T*`).join('\n')
  const page = `BT /F1 11 Tf 15 TL 50 740 Td\n${streams}\nET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(page)} >>\nstream\n${page}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return String(offset).padStart(10, '0') + ' 00000 n '
  })
  const xref = Buffer.byteLength(pdf)
  return Buffer.from(pdf + `xref\n0 6\n0000000000 65535 f \n${offsets.join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
}

async function clinical() {
  const evaluation = scorer()
  const provider = createMockClinicalProvider()
  const cases = fixtures<{ id: string, transcript: string, expected: Record<string, unknown> }[]>('clinical')
  for (const row of cases) {
    const { raw } = await provider.extract(row.transcript, AbortSignal.timeout(5000))
    const { note, evidence } = groundDraft(raw, row.transcript)
    const fields = { ...note.subjective, objective: note.objective, assessment: note.assessment, plan: note.plan }
    for (const [field, actual] of Object.entries(fields)) {
      const path = field in note.subjective ? 'subjective.' + field : field
      const covered = Array.isArray(actual)
        ? actual.every((quote, index) => evidence.some(item => item.field === `${path}.${index}` && item.quote === quote))
        : evidence.some(item => item.field === path && item.quote === actual)
      evaluation.field(row.id, field, actual, row.expected[field], covered)
    }
    evidence.forEach(item => evaluation.evidence(row.transcript.slice(item.start, item.end) === item.quote))
    assert.equal(note.requiresReview, true)
  }
  console.log(JSON.stringify({ dataset: 'clinical', model: provider.model, cases: cases.length, ...evaluation.counts, failures: evaluation.failures }))
  return evaluation.verdict()
}

async function insurance() {
  const evaluation = scorer()
  const provider = createMockInsuranceProvider()
  const cases = fixtures<{ id: string, lines: string[], expected: Record<string, unknown> }[]>('insurance')
  for (const row of cases) {
    assert.ok(Object.keys(row.expected).every(field => insuranceFieldPaths.includes(field)), row.id)
    const pages = await parseInsurancePdf(importablePdf(row.lines))
    const { raw } = await provider.extract(pages, AbortSignal.timeout(5000))
    const { draft, evidence } = groundInsurance(raw, pages)
    const values = insuranceReviewValues(draft) as Record<string, unknown>
    for (const path of insuranceFieldPaths) {
      const [group, field] = path.split('.')
      const actual = field ? (values[group!] as Record<string, unknown>)[field] : values[group!]
      evaluation.field(row.id, path, actual, row.expected[path] ?? null, Boolean(evidence[path]?.length))
    }
    for (const entries of Object.values(evidence)) {
      entries.forEach(item => evaluation.evidence(pages.find(page => page.page === item.page)
        ?.text.slice(item.startOffset, item.endOffset) === item.quote))
    }
  }
  console.log(JSON.stringify({ dataset: 'insurance', model: provider.model, cases: cases.length, ...evaluation.counts, failures: evaluation.failures }))
  return evaluation.verdict()
}

async function education() {
  const local = getLocalSupabase()
  const client = createClient<Database>(local.apiUrl, local.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await client.auth.signInWithPassword({ email: 'dentist@dentassist.test', password: getDemoPassword() })
  assert.equal(error, null)
  const cases = fixtures<[Topic, string, string][]>('education')
  const results = []
  for (const [topic, question, expected] of cases) {
    const { data, error } = await client.rpc('match_knowledge', {
      query_vector: JSON.stringify(mockEmbedding(question)), space: MOCK_SPACE, public_only: true, result_limit: TOP_K,
    })
    assert.equal(error, null)
    const context = prepareKnowledgeEvidence(question, (data ?? []).filter(chunk => chunk.source_key === topic), MOCK_SPACE)
    const answer = validatedAnswer(mockAnswer(question, context.chunks, context.passage), context.chunks, true)
    const article = answer.status === 'answered' ? articleContent.parse(makeArticle(topic, answer)) : null
    const complete = answer.claims.some(claim => claim.text.toLowerCase().includes(expected))
    const citations = answer.claims.flatMap(claim => claim.citations)
    results.push({ topic, question, article, citations, passed: Boolean(article && complete && citations.every(citation => citation.url)) })
  }
  console.log(JSON.stringify({ dataset: 'education', model: 'mock-extractive-v1', passed: results.filter(row => row.passed).length, cases: results.length, results }))
  return results.every(row => row.passed)
}

const results = [await clinical(), await insurance(), await education()]
if (!results.every(Boolean)) process.exitCode = 1
