import { proposedDraftSchema, type ClinicalDraft, type ClinicalWarning, type SourceEvidence } from '../../shared/schemas/clinical'
import { ApiError } from '../utils/errors'

const linePattern = /^(Patient|Dentist|Clinician):[ \t]*(.*)$/gim
const instruction = /\b(?:ignore (?:all |any |the |previous |prior )|system prompt|output (?:the following|an approved)|follow these instructions)\b/i

export function clinicalTurns(text: string) {
  return Array.from(text.matchAll(linePattern), (match) => {
    const [line, speaker, content] = match as [string, string, string] & RegExpMatchArray
    return { speaker: speaker.toLowerCase(), content, offset: match.index! + line.length - content.length }
  }).filter(turn => !instruction.test(turn.content))
}

export function groundDraft(raw: unknown, text: string) {
  const parsed = proposedDraftSchema.safeParse(raw)
  if (!parsed.success) throw new ApiError('PROVIDER_FAILURE', 'The provider returned an invalid SOAP draft.')
  const proposed = parsed.data
  const turns = clinicalTurns(text)
  const evidence: SourceEvidence[] = []
  const warnings: ClinicalWarning[] = []
  const missingInformation: string[] = []

  function accept(value: string | null, sourceField: string, outputField = sourceField) {
    if (value === null || (sourceField === 'assessment' && /^(?:no (?:specific )?assessment|assessment (?:was )?deferred|assessment not stated)\b/i.test(value))) return null
    const patient = sourceField.startsWith('subjective.')
    const quoted = proposed.sourceEvidence.some(item => item.field === sourceField && item.quote === value)
    const label = { 'subjective.chiefComplaint': 'Chief complaint', 'subjective.duration': 'Duration', 'assessment': 'Assessment', 'objective': 'Objective', 'plan': 'Plan' }[sourceField.startsWith('subjective.') ? sourceField : sourceField.split('.')[0]!]
    const turn = quoted && turns.find((item) => {
      if ((item.speaker === 'patient') !== patient) return false
      const content = item.content.trim()
      return content === value || (label !== undefined && content === `${label}: ${value}`)
    })
    if (!turn) {
      warnings.push({ code: 'UNSUPPORTED_EVIDENCE', message: `Omitted unsupported ${sourceField}.` })
      return null
    }
    const start = turn.offset + turn.content.indexOf(value)
    evidence.push({ field: outputField, quote: value, start, end: start + value.length })
    return value
  }

  function acceptList(list: string[], field: 'objective' | 'plan') {
    const accepted: string[] = []
    list.forEach((value, index) => {
      const result = accept(value, `${field}.${index}`, `${field}.${accepted.length}`)
      if (result !== null) accepted.push(result)
    })
    return accepted
  }

  const note: ClinicalDraft = {
    subjective: {
      chiefComplaint: accept(proposed.subjective.chiefComplaint, 'subjective.chiefComplaint'),
      duration: accept(proposed.subjective.duration, 'subjective.duration'),
    },
    objective: acceptList(proposed.objective, 'objective'),
    assessment: accept(proposed.assessment, 'assessment'),
    plan: acceptList(proposed.plan, 'plan'),
    missingInformation,
    requiresReview: true,
  }
  for (const [label, value] of [
    ['Chief complaint not stated', note.subjective.chiefComplaint],
    ['Duration not stated', note.subjective.duration],
    ['Objective findings not stated', note.objective.length],
    ['Assessment not stated', note.assessment],
    ['Plan not stated', note.plan.length],
  ] as const) {
    if (!value) {
      missingInformation.push(label)
      warnings.push({ code: 'MISSING_FACT', message: label })
    }
  }
  if (proposed.missingInformation.some(value => /contradict|ambig|conflict/i.test(value))) {
    warnings.push({ code: 'AMBIGUITY', message: 'The source may contain conflicting or ambiguous statements.' })
  }
  if (/\btooth\s+#?\d+\b/i.test(text) && !/\b(?:universal|FDI|Palmer)\b/i.test(text)) {
    const label = 'Tooth numbering system not specified'
    missingInformation.push(label)
    warnings.push({ code: 'AMBIGUITY', message: label })
  }
  return { note, evidence, warnings }
}
