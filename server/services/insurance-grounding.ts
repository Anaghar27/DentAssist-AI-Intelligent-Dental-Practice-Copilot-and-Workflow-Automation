import {
  INSURANCE_NORMALIZATION_VERSION, INSURANCE_PARSER_VERSION, INSURANCE_SCHEMA_VERSION, insuranceDraft, insuranceFieldPaths, insuranceProposal,
  type InsuranceEvidence, type InsuranceProposal, type InsuranceValues, type InsuranceWarning,
} from '../../shared/schemas/insurance'
import { ApiError } from '../utils/errors'
import type { PdfPage, PdfSpan } from './insurance-pdf'

const tierFields = {
  'annual maximum': 'annualMaximumCents',
  'annual maximum per member': 'annualMaximumCents',
  'individual deductible': 'individualDeductibleCents',
  'individual annual deductible': 'individualDeductibleCents',
  'family deductible': 'familyDeductibleCents',
  'family annual deductible': 'familyDeductibleCents',
  'preventive': 'preventivePct',
  'basic': 'basicPct',
  'major': 'majorPct',
  'orthodontic': 'orthodonticPct',
} as const
const scalarFields = {
  'provider': 'provider',
  'carrier': 'provider',
  'insurance carrier': 'provider',
  'plan name': 'planName',
  'member name': 'memberName',
  'member id': 'memberId',
  'group number': 'groupNumber',
  'plan type': 'planType',
  'effective date': 'effectiveDate',
  'benefit start': 'benefitPeriod.start',
  'benefit end': 'benefitPeriod.end',
  'currency': 'currency',
  'waiting period': 'waitingPeriod',
  'frequency limit': 'frequencyLimits',
  'frequency limits': 'frequencyLimits',
  'exclusion': 'exclusions',
  'exclusions': 'exclusions',
} as const
const tierLabels = new Map<string, string>(Object.entries(tierFields))
const labels = new Map<string, string>(Object.entries(scalarFields))
const currencies = new Set(Intl.supportedValuesOf('currency'))
const arrayFields = new Set(['frequencyLimits', 'exclusions'])
const identifiers = new Set(['memberId', 'groupNumber'])
type Value = string | number | string[] | null
interface Statement { field: string, value: string, evidence: InsuranceEvidence, context?: InsuranceEvidence }
interface Resolved { value: Value, evidence: InsuranceEvidence[], conflict?: boolean, invalid?: boolean }

function detailsRow(line: string): [string, string][] {
  const carrier = /^Insurance carrier (.{1,300})$/i.exec(line)
  if (carrier) return [['provider', carrier[1]!]]
  const pair = /^(Plan name \/ type|Group number \/ member ID|Member \/ effective date) ([^/]{1,300}) \/ ([^/]{1,300})$/i.exec(line)
  switch (pair?.[1]?.toLowerCase()) {
    case 'plan name / type': return [['planName', pair![2]!], ['planType', pair![3]!]]
    case 'group number / member id': return [['groupNumber', pair![2]!], ['memberId', pair![3]!]]
    case 'member / effective date': return [['memberName', pair![2]!], ['effectiveDate', pair![3]!]]
  }
  const period = /^Benefit period ([A-Z]+ \d{1,2}) through ([A-Z]+ \d{1,2}), (\d{4})$/i.exec(line)
  return period ? [['benefitPeriod.start', `${period[1]}, ${period[3]}`], ['benefitPeriod.end', `${period[2]}, ${period[3]}`]] : []
}

const networkColumns = '(in-network|out-of-network)(?: plan pays)?'
const tableHeader = new RegExp(`^(?:benefit|service category)(?: *\\| *| )${networkColumns}(?: *\\| *| )${networkColumns}$`, 'i')
const amount = '(?:[A-Z]{3} |\\$)?(?:\\d+|\\d{1,3}(?:,\\d{3})+)(?:\\.\\d{2})?%?'
const textTableRow = new RegExp(`^(.{1,120}?) (${amount}) (${amount})$`)

const moneyValue = /^(?:([A-Z]{3}) |(\$))?(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{2}))?$/

function benefitCells(line: string) {
  return line.includes('|') ? line.split('|').map(cell => cell.trim()) : textTableRow.exec(line)?.slice(1) ?? []
}

function benefitField(label: string) {
  return tierLabels.get(label.replace(/ \([^()]+\)$/, '').toLowerCase())
}

function spanAt(spans: PdfSpan[], offset: number) {
  return spans.find(span => offset >= span.start && offset < span.end)
}

function alignedColumns(header: string, headerStart: number, line: string, rowStart: number,
  cells: string[], spans: PdfPage['spans']) {
  // Explicit delimiters and single text runs encode the cell order directly.
  if (!spans || (header.includes('|') && line.includes('|'))) return true
  const headerSpans = spans[headerStart] ?? []
  const rowSpans = spans[rowStart] ?? []
  const names = tableHeader.exec(header)
  const leftHeader = spanAt(headerSpans, header.indexOf(names![1]!))
  const rightHeader = spanAt(headerSpans, header.lastIndexOf(names![2]!))
  const labelHeader = spanAt(headerSpans, 0)
  const left = spanAt(rowSpans, line.indexOf(cells[1]!, cells[0]!.length))
  const right = spanAt(rowSpans, line.lastIndexOf(cells[2]!))
  if (!leftHeader || !rightHeader || !left || !right || !labelHeader) return false
  if (leftHeader === rightHeader || left === right) return headerSpans.length === 1 && rowSpans.length === 1
  if (leftHeader.right > rightHeader.x || left.right > right.x) return false
  const boundary = (leftHeader.right + rightHeader.x) / 2
  const labelBoundary = labelHeader === leftHeader ? leftHeader.x : (labelHeader.right + leftHeader.x) / 2
  return left.x >= labelBoundary && left.right <= boundary && right.x >= boundary
}

function statements(pages: PdfPage[]) {
  const result: Statement[] = []
  for (const { page, text, spans } of pages) {
    let offset = 0
    let inDetailsTable = false
    let table: { header: string, start: number, first: 'inNetwork' | 'outOfNetwork' } | undefined
    for (const line of text.split('\n')) {
      const start = offset
      offset += line.length + 1
      const header = tableHeader.exec(line)
      if (header && header[1]!.toLowerCase() !== header[2]!.toLowerCase()) {
        table = { header: line, start, first: header[1]!.toLowerCase() === 'in-network' ? 'inNetwork' : 'outOfNetwork' }
        inDetailsTable = false
        continue
      }
      const cells = benefitCells(line)
      const benefit = cells.length === 3 ? benefitField(cells[0]!) : undefined
      if (table && benefit && line.length <= 500) {
        const { header, start: headerStart, first } = table
        if (!alignedColumns(header, headerStart, line, start, cells, spans)) continue
        const tiers = [first, first === 'inNetwork' ? 'outOfNetwork' : 'inNetwork']
        for (const [index, tier] of tiers.entries()) {
          const value = cells[index + 1]!
          if (!value || value.length > 300) continue
          const field = `${tier}.${benefit}`
          result.push({
            field, value,
            evidence: { fieldPath: field, page, quote: line, startOffset: start, endOffset: start + line.length },
            context: { fieldPath: field, page, quote: header, startOffset: headerStart, endOffset: headerStart + header.length },
          })
        }
        continue
      }
      table = undefined
      if (/^field details$/i.test(line)) {
        inDetailsTable = true
        continue
      }
      if (inDetailsTable) {
        const columns = detailsRow(line)
        for (const [field, value] of columns) {
          result.push({
            field, value: value.trim(),
            evidence: { fieldPath: field, page, quote: line, startOffset: start, endOffset: start + line.length },
          })
        }
        if (columns.length) continue
        inDetailsTable = false
      }
      const pair = /^([^:]{1,80}): (.{1,300})$/.exec(line)
      if (!pair) continue
      const label = pair[1]!.toLowerCase()
      const tier = /^(in|out[ -]of)[ -]network (.*)$/.exec(label)
      const tierField = tier && tierLabels.get(tier[2]!)
      const field = tierField ? `${tier![1] === 'in' ? 'inNetwork' : 'outOfNetwork'}.${tierField}` : labels.get(label)
      if (!field) continue
      const evidence = { fieldPath: field, page, quote: line, startOffset: start, endOffset: start + line.length }
      result.push({ field, value: pair[2]!.trim(), evidence })
    }
  }
  return result
}

const months = 'january february march april may june july august september october november december'.split(' ')

function normalize(field: string, value: string, currency: Value): Value {
  if (/^(?:not stated|not available|n\/a|unknown|—)$/i.test(value)) return null
  if (field.endsWith('Cents')) {
    const match = moneyValue.exec(value)
    if (!match || !currency || (match[1] && match[1] !== currency) || (match[2] && currency !== 'USD')) return null
    const result = Number(match[3]!.replaceAll(',', '')) * 100 + Number(match[4] ?? 0)
    return Number.isSafeInteger(result) ? result : null
  }
  if (field.endsWith('Pct')) {
    const match = /^(\d{1,3}(?:\.\d{1,4})?)%$/.exec(value)
    const pct = match ? Number(match[1]) : Infinity
    return pct <= 100 ? pct : null
  }
  if (field === 'effectiveDate' || field.startsWith('benefitPeriod.')) {
    const named = /^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})$/i.exec(value)
    const month = named && months.indexOf(named[1]!.toLowerCase()) + 1
    const iso = named ? `${named[3]}-${String(month).padStart(2, '0')}-${named[2]!.padStart(2, '0')}` : value
    const date = new Date(iso)
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(+date) && date.toISOString().slice(0, 10) === iso ? iso : null
  }
  if (field === 'currency') return currencies.has(value) ? value : null
  if (field === 'planType') {
    const name = value.toUpperCase()
    return ['PPO', 'HMO', 'EPO'].includes(name) ? name : name === 'INDEMNITY' ? 'indemnity' : 'other'
  }
  return value
}

function citations(rows: Statement[]) {
  const found = new Map<string, InsuranceEvidence>()
  for (const row of rows) {
    for (const item of row.context ? [row.context, row.evidence] : [row.evidence]) {
      found.set(`${item.page}:${item.startOffset}`, item)
    }
  }
  return [...found.values()]
}

function resolve(rows: Statement[], field: string, currency: Value, currencyAppliesToUntagged = true): Resolved {
  const matches = rows.filter(row => row.field === field)
  const values = matches.map(row => normalize(field, row.value,
    currencyAppliesToUntagged || !field.endsWith('Cents') || moneyValue.exec(row.value)?.[1] ? currency : null))
  const supported = [...new Set(values.filter((value): value is string | number => value !== null && !Array.isArray(value)))]
  const valid = matches.filter((_, index) => values[index] !== null)
  const evidence = citations(valid)
  const invalid = values.includes(null) && !matches.every(row => /^(?:not stated|not available|n\/a|unknown|—)$/i.test(row.value))
  if (invalid) return { value: null, evidence: citations(matches.slice(0, 4)), invalid: true }
  if (arrayFields.has(field) && supported.length) {
    const none = (value: unknown) => typeof value === 'string' && /^(?:none|no exclusions|no frequency limits)$/i.test(value)
    if (supported.some(none)) return supported.every(none)
      ? { value: [], evidence: evidence.slice(0, 1) }
      : { value: null, evidence: evidence.slice(0, 4), conflict: true }
    if (supported.length > 12) return { value: null, evidence: evidence.slice(0, 4), invalid: true }
    return {
      value: supported as string[],
      evidence: supported.map(value => matches[values.indexOf(value)]!.evidence),
    }
  }
  // A different unrecognized plan label is also a conflict when both labels map to other.
  const otherLabels = field === 'planType' && supported[0] === 'other'
    ? new Set(matches.filter((_, i) => values[i] === 'other').map(row => row.value))
    : new Set()
  if (supported.length > 1 || otherLabels.size > 1) {
    const distinct = new Map<string, Statement>()
    matches.forEach((row, i) => {
      if (values[i] !== null) distinct.set(String(field === 'planType' ? row.value : values[i]), row)
    })
    return { value: null, evidence: citations([...distinct.values()].slice(0, 4)), conflict: true }
  }
  return { value: supported[0] ?? null, evidence: citations(valid.slice(0, 1)) }
}

function fieldValue(values: InsuranceValues, path: string): Value {
  const [group, key] = path.split('.')
  const value = values[group as keyof InsuranceValues]
  return (key ? (value as unknown as Record<string, Value>)[key] : value) as Value
}

function fromFields(values: Map<string, Value>): InsuranceValues {
  const flat: Record<string, Value | Record<string, Value>> = {}
  for (const [path, value] of values) {
    const [group, key] = path.split('.') as [string, string?]
    if (!key) flat[group] = value
    else ((flat[group] ??= {}) as Record<string, Value>)[key] = value
  }
  return flat as unknown as InsuranceValues
}

function readSource(pages: PdfPage[]) {
  const rows = statements(pages)
  const hasDocumentCurrency = rows.some(row => row.field === 'currency')
  for (const row of [...rows]) {
    if (!row.field.endsWith('Cents')) continue
    const code = moneyValue.exec(row.value)?.[1]
    if (code) rows.push({ field: 'currency', value: code, evidence: { ...row.evidence, fieldPath: 'currency' } })
  }
  const currency = resolve(rows, 'currency', null)
  const resolved = new Map(insuranceFieldPaths.filter(field => field !== 'otherPlanTypeLabel')
    .map(field => [field, field === 'currency' ? currency : resolve(rows, field, currency.value, hasDocumentCurrency)]))
  const plan = resolved.get('planType')!
  const otherPlan = plan.value === 'other' && rows.find(row => row.field === 'planType'
    && plan.evidence.some(item => item.page === row.evidence.page && item.startOffset === row.evidence.startOffset))
  resolved.set('otherPlanTypeLabel', otherPlan
    ? { value: otherPlan.value, evidence: plan.evidence.map(item => ({ ...item, fieldPath: 'otherPlanTypeLabel' })) }
    : { value: null, evidence: [] })
  const start = resolved.get('benefitPeriod.start')!
  const end = resolved.get('benefitPeriod.end')!
  if (typeof start.value === 'string' && typeof end.value === 'string' && start.value > end.value) {
    const evidence = [...start.evidence, ...end.evidence]
    for (const field of ['benefitPeriod.start', 'benefitPeriod.end']) {
      resolved.set(field, { value: null, evidence: evidence.map(item => ({ ...item, fieldPath: field })), conflict: true })
    }
  }
  return resolved
}

export function mockInsuranceProposal(pages: PdfPage[]): InsuranceProposal {
  const source = readSource(pages)
  return {
    values: fromFields(new Map([...source].map(([field, result]) => [field, result.value]))),
    citations: [...source.values()].filter(item => item.value !== null).flatMap(item => item.evidence.map(({ fieldPath, page, quote }) => ({
      fieldPath, page, quote,
    }))),
  }
}

export function groundInsurance(raw: unknown, pages: PdfPage[]) {
  const proposal = insuranceProposal.safeParse(raw)
  if (!proposal.success) {
    throw new ApiError('PROVIDER_FAILURE', 'The extraction did not match the insurance schema.')
  }
  const result = new Map<string, Value>()
  const evidence = new Map<string, InsuranceEvidence[]>()
  const warnings: InsuranceWarning[] = []
  const sourceFields = readSource(pages)
  const unmatchedTier = pages.some(page => page.text.split('\n').some(line =>
    (benefitField(benefitCells(line)[0] ?? '') || benefitField(/^([^:]+):/.exec(line)?.[1] ?? ''))
    && ![...sourceFields.values()].some(result => result.evidence.some(item => item.page === page.page && item.quote === line))))
  if (unmatchedTier) {
    warnings.push({ code: 'AMBIGUOUS_TIER', fieldPath: null, severity: 'warning', message: 'A benefit could not be assigned to an explicit network tier.' })
  }
  if (pages.some(page => !/\p{L}{2,}/u.test(page.text))) {
    warnings.push({ code: 'EMPTY_PAGE', fieldPath: null, severity: 'warning', message: 'A page did not contain readable text.' })
  }
  for (const [fieldPath, source] of sourceFields) {
    const proposed = fieldValue(proposal.data.values, fieldPath)
    const cited = (item: InsuranceEvidence) => proposal.data.citations.some(citation => citation.fieldPath === fieldPath
      && citation.page === item.page && citation.quote === item.quote)
    const supported = source.value !== null && JSON.stringify(source.value) === JSON.stringify(proposed)
      && source.evidence.every(cited)
      && proposal.data.citations.filter(item => item.fieldPath === fieldPath).every(item =>
        source.evidence.some(expected => expected.page === item.page && expected.quote === item.quote))
    result.set(fieldPath, supported ? source.value : null)
    if (source.conflict || source.invalid) {
      evidence.set(fieldPath, source.evidence)
      warnings.push({ code: source.conflict ? 'CONFLICT' : 'UNSUPPORTED_VALUE', fieldPath, severity: 'warning',
        message: source.conflict
          ? 'The source contains conflicting values.'
          : fieldPath.endsWith('Cents') && sourceFields.get('currency')?.value === null
            ? 'The source does not identify a single currency for this amount.'
            : 'The value could not be normalized using the source labels and currency.' })
    }
    else if (supported) {
      evidence.set(fieldPath, source.evidence)
    }
    else if (proposed !== null || source.value !== null || proposal.data.citations.some(item => item.fieldPath === fieldPath)) {
      warnings.push({ code: 'UNSUPPORTED_EVIDENCE', fieldPath, severity: 'warning', message: 'A value could not be confirmed against the cited source.' })
    }
    if (identifiers.has(fieldPath) && !supported) {
      warnings.push({ code: 'MISSING_IDENTIFIER', fieldPath, severity: 'blocking', message: 'A member or group identifier requires human review.' })
    }
  }
  if (result.get('planType') === 'other' && result.get('otherPlanTypeLabel') === null) {
    result.set('planType', null)
    evidence.delete('planType')
  }
  if (result.get('planType') !== 'other') {
    result.set('otherPlanTypeLabel', null)
    evidence.delete('otherPlanTypeLabel')
  }
  // Money is only usable when a matching explicit currency is also grounded.
  if (result.get('currency') === null) {
    for (const [field, value] of result) {
      if (!field.endsWith('Cents') || value === null) continue
      result.set(field, null)
      evidence.delete(field)
      warnings.push({ code: 'UNSUPPORTED_EVIDENCE', fieldPath: field, severity: 'warning', message: 'The source currency could not be confirmed.' })
    }
  }
  const draft = insuranceDraft.parse({
    ...fromFields(result),
    schemaVersion: INSURANCE_SCHEMA_VERSION,
    parserVersion: INSURANCE_PARSER_VERSION,
    normalizationVersion: INSURANCE_NORMALIZATION_VERSION,
    missingFields: [...result].filter(([key, value]) => value === null && key !== 'otherPlanTypeLabel').map(([key]) => key).sort(),
  })
  return { draft, evidence: Object.fromEntries(evidence), warnings }
}
