import type { H3Event } from 'h3'
import { z } from 'zod'
import { clinicalStatus } from '../../shared/schemas/clinical'
import { INSURANCE_SCHEMA_VERSION, LEGACY_INSURANCE_NORMALIZATION_VERSION, insuranceDraft, insuranceEvidence, insuranceWarning, reviewedInsuranceSchema, type insuranceExtract, type insuranceQuery } from '../../shared/schemas/insurance'
import type { InsuranceRecord, InsuranceSummary } from '../../shared/types/insurance'
import { publicInferenceModel } from '../../shared/public-inference'
import { INSURANCE_PROMPT_VERSION, INSURANCE_SYSTEM_PROMPT } from '../prompts/insurance'
import { createOpenAIInsuranceProvider, createMockInsuranceProvider, insuranceProviderSchema } from '../providers/insurance-ai'
import { requireStaff, type StaffContext } from '../utils/auth'
import { ApiError, internalError, notFound } from '../utils/errors'
import { totalPages } from '../utils/patients'
import { requireCapability } from '../utils/permissions'
import { clinicalWriter, consumeResourceQuota } from './clinical-writer'
import { documentSummary, privateVerifiedSource, sourceStorage, verifyPdfBytes, visibleDocument, visiblePatient } from './documents'
import { groundInsurance } from './insurance-grounding'
import { runPublicInference } from './public-inference'
import { reviewDetail } from './reviews'
import { extractWithDeadline, requireInferenceAvailable } from './provider-deadline'
import { sha256 } from './source-validation'

const FIELDS = 'id,created_at,workflows!inner(id,patient_id,document_id,status,version,patients!inner(display_name,patient_code),documents!inner(original_filename),ai_runs(provider,task_type,status))'
const evidenceMap = z.record(z.string(), insuranceEvidence.array().max(12))

interface SummaryRow {
  id: string
  created_at: string
  workflows: {
    id: string
    patient_id: string
    document_id: string
    status: string
    version: number
    patients: { display_name: string, patient_code: string }
    documents: { original_filename: string }
    ai_runs: { provider: string, task_type: string, status: string }[]
  }
}

function summary(row: SummaryRow): InsuranceSummary {
  const flow = row.workflows
  return {
    id: row.id, workflowId: flow.id, patientId: flow.patient_id, documentId: flow.document_id,
    patientName: flow.patients.display_name, patientCode: flow.patients.patient_code, filename: flow.documents.original_filename,
    status: clinicalStatus.parse(flow.status), version: flow.version, createdAt: row.created_at,
    provider: flow.ai_runs.find(run => run.status === 'succeeded' && run.task_type === 'insurance_extraction')?.provider ?? null,
  }
}

export async function requireInsurance(event: H3Event) {
  const staff = await requireStaff(event)
  requireCapability(staff.profile, 'insurance:read')
  return staff
}

export async function listInsurance(staff: StaffContext, query: z.infer<typeof insuranceQuery>) {
  const { page, pageSize, patientId, status } = query
  const offset = (page - 1) * pageSize
  let request = staff.client.from('insurance_records').select(FIELDS, { count: 'exact' })
  if (patientId) request = request.eq('workflows.patient_id', patientId)
  if (status) request = request.eq('workflows.status', status)
  const { data, count, error } = await request.order('created_at', { ascending: false }).order('id').range(offset, offset + pageSize - 1)
  if (error && error.code !== 'PGRST103') throw internalError()
  const total = count ?? 0
  return { items: (data ?? []).map(summary), pagination: { page, pageSize, total, totalPages: totalPages(total, pageSize) } }
}

export async function insuranceRecord(staff: StaffContext, id: string): Promise<InsuranceRecord> {
  const { data, error } = await staff.client.from('insurance_records')
    .select(`${FIELDS},extracted_data,reviewed_data,field_evidence,validation_warnings`).eq('id', id).maybeSingle()
  if (error) throw internalError()
  if (!data) throw notFound('Insurance draft not found.')
  const item = summary(data)
  const [source, review] = await Promise.all([
    visibleDocument(staff, item.documentId, 'insurance_pdf'),
    reviewDetail(staff, item.workflowId, item.version, item.status, data.reviewed_data, reviewedInsuranceSchema),
  ])
  return {
    ...item,
    draft: insuranceDraft.safeParse(data.extracted_data).data ?? null,
    evidence: evidenceMap.safeParse(data.field_evidence).data ?? {},
    warnings: insuranceWarning.array().safeParse(data.validation_warnings).data ?? [],
    source: documentSummary(source),
    requiresReview: review.approved === null,
    review,
  }
}

export async function insuranceSource(event: H3Event, staff: StaffContext, id: string) {
  const record = await insuranceRecord(staff, id)
  const row = await visibleDocument(staff, record.documentId, 'insurance_pdf')
  await consumeResourceQuota(event, staff.profile.id, 'insurance', 'parse_source')
  const storage = sourceStorage(event, 'insurance_pdf')
  const source = await privateVerifiedSource(event, staff, row, storage)
  const normalization = record.draft?.normalizationVersion ?? LEGACY_INSURANCE_NORMALIZATION_VERSION
  const { pages } = await verifyPdfBytes(storage, source, source.version, normalization)
  return { pages: pages.map(({ page, text }) => ({ page, text })) }
}

export async function extractInsurance(event: H3Event, staff: StaffContext, input: z.infer<typeof insuranceExtract>, approvedFixture = false) {
  const config = useRuntimeConfig(event)
  requireInferenceAvailable(config.insuranceProviderMode, config.inferenceDisabled)
  await visiblePatient(staff, input.patientId)
  const row = await visibleDocument(staff, input.documentId, 'insurance_pdf')
  if (row.patient_id !== input.patientId) throw notFound('Source not found for this patient.')
  const storage = sourceStorage(event, 'insurance_pdf')
  if (row.upload_status !== 'verified' || row.storage_mode !== storage.mode) throw new ApiError('CONFLICT', 'Verify this PDF before extraction.')
  await consumeResourceQuota(event, staff.profile.id, 'insurance', 'generate')
  const source = await privateVerifiedSource(event, staff, row, storage)
  const requestedModel = config.insuranceProviderMode === 'openai'
    ? config.openaiInsuranceModel || config.openaiClinicalModel
    : null
  const requestHash = sha256(JSON.stringify(['insurance', staff.profile.id, input.patientId, row.id,
    source.version, source.checksum, storage.mode, config.insuranceProviderMode, requestedModel]))
  const write = clinicalWriter(event, staff.profile.id, 'insurance')
  const claim = await write<{ outcome: string, workflowId?: string, recordId?: string }>('claim', {
    ...input, requestHash, storageMode: storage.mode, version: source.version, checksum: source.checksum,
  })
  if (claim.outcome !== 'claimed' || !claim.workflowId) {
    if (claim.outcome === 'pending_review' && claim.recordId) return { record: await insuranceRecord(staff, claim.recordId), replay: true }
    if (claim.outcome === 'different') throw new ApiError('CONFLICT', 'This idempotency key was used for different input.')
    if (claim.outcome === 'failed') throw new ApiError('CONFLICT', 'This extraction failed. Submit a new extraction key to try again.')
    throw new ApiError('CONFLICT', 'Extraction is already in progress or has changed state.')
  }

  const workflowId = claim.workflowId
  let started: number | undefined
  let attempts = 0
  let usage: { actualModel?: string, inputTokens: number | null, outputTokens: number | null } | undefined
  const metrics = () => ({
    workflowId, attempts, actualModel: usage?.actualModel,
    latencyMs: started === undefined ? null : Math.round(performance.now() - started),
    inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null,
  })
  let recordId: string
  try {
    const deadline = Number(config.insuranceDeadlineMs)
    if (!Number.isInteger(deadline) || deadline < 1 || deadline > 60_000) throw new ApiError('UNAVAILABLE')
    const provider = config.insuranceProviderMode === 'mock'
      ? createMockInsuranceProvider(config.insuranceMockScenario)
      : requestedModel !== null ? createOpenAIInsuranceProvider(config.openaiApiKey, requestedModel) : null
    if (!provider) throw new ApiError('UNAVAILABLE')
    const { pages } = await verifyPdfBytes(storage, source, source.version)
    if (approvedFixture && staff.profile.demo) {
      const live = await runPublicInference(event, staff, { kind: 'insurance', workflow: workflowId }, {
        name: 'insurance_extraction', schema: insuranceProviderSchema(), system: INSURANCE_SYSTEM_PROMPT,
        content: JSON.stringify({ pages: pages.map(({ page, text }) => ({ page, text })) }),
      }, raw => groundInsurance(raw, pages))
      if (live) {
        attempts = 1
        usage = { inputTokens: live.inputTokens, outputTokens: live.outputTokens, actualModel: publicInferenceModel }
        await write('start_run', { workflowId, provider: 'openai', model: publicInferenceModel,
          promptVersion: INSURANCE_PROMPT_VERSION, schemaVersion: INSURANCE_SCHEMA_VERSION })
        const saved = await write<{ recordId: string }>('succeed', { ...metrics(), ...live.value })
        return { record: await insuranceRecord(staff, saved.recordId), replay: false }
      }
    }

    await write('start_run', { workflowId, provider: provider.name, model: provider.model,
      promptVersion: INSURANCE_PROMPT_VERSION, schemaVersion: INSURANCE_SCHEMA_VERSION })
    started = performance.now()
    const response = await extractWithDeadline(provider, pages, deadline, async (signal) => {
      if (provider.name === 'openai') await consumeResourceQuota(event, staff.profile.id, 'insurance', 'openai_attempt')
      if (!signal.aborted) attempts++
    })
    usage = response
    const run = metrics()
    const draft = groundInsurance(response.raw, pages)
    const saved = await write<{ recordId: string }>('succeed', { ...run, ...draft })
    recordId = saved.recordId
  }
  catch (error) {
    const safe = error instanceof ApiError ? error : internalError()
    await write('fail', { ...metrics(), errorCode: safe.code }).catch(() => {
      console.warn(`[insurance] failure persistence unavailable requestId=${event.context.requestId}`)
    })
    throw safe
  }
  return { record: await insuranceRecord(staff, recordId), replay: false }
}
