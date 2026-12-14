import type { H3Event } from 'h3'
import { z } from 'zod'
import { clinicalStatus, draftSchema, evidenceSchema, warningSchema, type generationRequest, type noteQuery } from '../../shared/schemas/clinical'
import { reviewedClinicalSchema } from '../../shared/schemas/review'
import type { ClinicalNote, ClinicalSummary } from '../../shared/types/clinical'
import { publicInferenceModel } from '../../shared/public-inference'
import { CLINICAL_PROMPT_VERSION, CLINICAL_SYSTEM_PROMPT } from '../prompts/clinical'
import { clinicalProviderShape, createMockClinicalProvider, createOpenAIProvider, type ProviderOutput } from '../providers/clinical-ai'
import type { StaffContext } from '../utils/auth'
import { ApiError, internalError, notFound } from '../utils/errors'
import { totalPages } from '../utils/patients'
import { clinicalWriter, consumeResourceQuota } from './clinical-writer'
import { documentSummary, privateVerifiedSource, sourceStorage, verifyBytes, visibleDocument, visiblePatient } from './documents'
import { extractWithDeadline, requireInferenceAvailable } from './provider-deadline'
import { runPublicInference } from './public-inference'
import { reviewDetail } from './reviews'
import { groundDraft } from './soap'
import { encodeTranscript, sha256 } from './source-validation'

const FLOW_FIELDS = 'id,patient_id,document_id,status,version'
const NOTE_FIELDS = 'id,created_at'

interface NoteRow {
  id: string
  created_at: string
  workflows: { id: string, patient_id: string, document_id: string, status: string, version: number }
}

function noteSummary(row: NoteRow): ClinicalSummary {
  return {
    id: row.id, workflowId: row.workflows.id, patientId: row.workflows.patient_id, documentId: row.workflows.document_id,
    status: clinicalStatus.parse(row.workflows.status), version: row.workflows.version, createdAt: row.created_at,
  }
}

export async function listClinicalNotes(staff: StaffContext, query: z.infer<typeof noteQuery>) {
  const { page, pageSize, patientId, status } = query
  const offset = (page - 1) * pageSize
  let request = staff.client.from('clinical_notes').select(`${NOTE_FIELDS},workflows!inner(${FLOW_FIELDS})`, { count: 'exact' })
  if (patientId) request = request.eq('workflows.patient_id', patientId)
  if (status) request = request.eq('workflows.status', status)
  const { data, count, error } = await request.order('created_at', { ascending: false }).order('id').range(offset, offset + pageSize - 1)
  if (error && error.code !== 'PGRST103') throw internalError()
  const total = count ?? 0
  return { items: (data ?? []).map(noteSummary), pagination: { page, pageSize, total, totalPages: totalPages(total, pageSize) } }
}

export async function clinicalNote(staff: StaffContext, id: string): Promise<ClinicalNote> {
  const { data, error } = await staff.client.from('clinical_notes')
    .select(`${NOTE_FIELDS},generated_note,reviewed_note,source_evidence,validation_warnings,workflows!inner(${FLOW_FIELDS})`)
    .eq('id', id).maybeSingle()
  if (error) throw internalError()
  if (!data) throw notFound('Note not found.')
  const summary = noteSummary(data)
  const [source, run, review] = await Promise.all([
    visibleDocument(staff, summary.documentId),
    staff.client.from('ai_runs').select('provider').eq('workflow_id', summary.workflowId).eq('task_type', 'clinical_soap')
      .eq('status', 'succeeded').limit(1).maybeSingle(),
    reviewDetail(staff, summary.workflowId, summary.version, summary.status, data.reviewed_note, reviewedClinicalSchema),
  ])
  if (run.error) throw internalError()
  const draft = draftSchema.safeParse(data.generated_note)
  return {
    ...summary,
    generatedNote: draft.success ? draft.data : null,
    requiresReview: review.approved === null,
    review,
    evidence: evidenceSchema.array().safeParse(data.source_evidence).data ?? [],
    warnings: warningSchema.array().safeParse(data.validation_warnings).data ?? [],
    source: documentSummary(source),
    provider: run.data?.provider ?? null,
  }
}

interface ClaimedGeneration {
  outcome: 'claimed'
  workflowId: string
  documentId: string
  key: string | null
}

type Claim = ClaimedGeneration | { outcome: string, noteId?: string }

export async function generateClinicalNote(event: H3Event, staff: StaffContext, input: z.infer<typeof generationRequest>, approvedFixture = false) {
  const config = useRuntimeConfig(event)
  requireInferenceAvailable(config.aiProviderMode, config.inferenceDisabled)
  await visiblePatient(staff, input.patientId)
  const storage = sourceStorage(event)
  const row = input.documentId ? await visibleDocument(staff, input.documentId) : null
  if (row && (row.patient_id !== input.patientId || row.upload_status !== 'verified' || row.storage_mode !== storage.mode)) {
    throw notFound('Verified source not found for this patient.')
  }
  const bytes = input.transcript === undefined ? null : encodeTranscript(input.transcript)
  const checksum = bytes ? sha256(bytes) : null
  await consumeResourceQuota(event, staff.profile.id, 'clinical', 'generate')
  const requestHash = sha256(JSON.stringify([storage.mode, config.aiProviderMode, input.patientId, row ? 'document' : 'paste', row?.id ?? checksum]))
  const write = clinicalWriter(event, staff.profile.id)
  const result = await write<Claim>('claim', {
    patientId: input.patientId, documentId: row?.id, idempotencyKey: input.idempotencyKey, requestHash,
    storageMode: storage.mode, filename: 'pasted-transcript.txt', sizeBytes: bytes?.length, checksum,
  })
  if (!('workflowId' in result)) {
    if (result.outcome === 'pending_review' && result.noteId) return { note: await clinicalNote(staff, result.noteId), replay: true }
    if (result.outcome === 'different') throw new ApiError('CONFLICT', 'This idempotency key was used for different input.')
    if (result.outcome === 'failed') throw new ApiError('CONFLICT', 'This generation failed. Submit a new generation key to try again.')
    throw new ApiError('CONFLICT', 'Generation is already in progress or has changed state.')
  }

  const workflowId = result.workflowId
  let started: number | null = null
  let usage: ProviderOutput | undefined
  let attempts = 0
  let noteId: string
  const runMetrics = () => ({
    workflowId, attempts, latencyMs: started === null ? null : Math.max(0, Math.round(performance.now() - started)),
    inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null,
  })

  try {
    const provider = config.aiProviderMode === 'mock'
      ? createMockClinicalProvider(config.clinicalMockScenario)
      : config.aiProviderMode === 'openai' ? createOpenAIProvider(config.openaiApiKey, config.openaiClinicalModel) : null
    const deadline = Number(config.clinicalDeadlineMs)
    if (!provider || !Number.isInteger(deadline) || deadline < 1 || deadline > 60_000) throw new ApiError('UNAVAILABLE')
    let text: string
    if (row) {
      const source = await privateVerifiedSource(event, staff, row, storage)
      text = (await verifyBytes(storage, source, source.version)).text
    }
    else {
      if (!bytes || !checksum || !result.key) throw internalError()
      const source = { key: result.key, checksum, sizeBytes: bytes.length }
      const version = await storage.put(source, bytes)
      const verified = await verifyBytes(storage, source, version)
      await write('verify', { documentId: result.documentId, storageMode: storage.mode, version: verified.version })
      text = verified.text
    }

    if (approvedFixture && staff.profile.demo) {
      const schema = z.toJSONSchema(clinicalProviderShape)
      delete schema.$schema
      const live = await runPublicInference(event, staff, { kind: 'clinical', workflow: workflowId }, {
        name: 'clinical_soap', schema, system: CLINICAL_SYSTEM_PROMPT, content: JSON.stringify({ transcript: text }),
      }, raw => groundDraft(raw, text))
      if (live) {
        attempts = 1
        usage = { raw: null, inputTokens: live.inputTokens, outputTokens: live.outputTokens }
        await write('start_run', { workflowId, provider: 'openai', model: publicInferenceModel, promptVersion: CLINICAL_PROMPT_VERSION })
        const saved = await write<{ noteId: string }>('succeed', { ...runMetrics(), ...live.value })
        return { note: await clinicalNote(staff, saved.noteId), replay: false }
      }
    }

    await write('start_run', { workflowId, provider: provider.name, model: provider.model, promptVersion: CLINICAL_PROMPT_VERSION })
    started = performance.now()
    usage = await extractWithDeadline(provider, text, deadline, async (signal) => {
      if (provider.name === 'openai') await consumeResourceQuota(event, staff.profile.id, 'clinical', 'openai_attempt')
      if (!signal.aborted) attempts++
    })
    const metrics = runMetrics()
    const draft = groundDraft(usage.raw, text)
    const saved = await write<{ noteId: string }>('succeed', { ...metrics, ...draft })
    noteId = saved.noteId
  }
  catch (error) {
    const safe = error instanceof ApiError ? error : internalError()
    await write('fail', { ...runMetrics(), errorCode: safe.code }).catch(() => {
      console.warn(`[clinical] failure persistence unavailable requestId=${event.context.requestId}`)
    })
    throw safe
  }

  return { note: await clinicalNote(staff, noteId), replay: false }
}
