<script setup lang="ts">
import { insuranceReviewValues, LEGACY_INSURANCE_NORMALIZATION_VERSION, type InsuranceEvidence, type InsuranceValues } from '#shared/schemas/insurance'
import { workflowLabels } from '#shared/review-presentation'
import type { InsuranceRecord } from '#shared/types/insurance'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'insurance'] })
useHead({ title: 'Insurance draft | DentAssist AI' })

const route = useRoute()
const id = computed(() => String(route.params.id))
const { data, status, refresh } = useApiGet<InsuranceRecord>(() => `insurance-${id.value}`, () => `/api/insurance/${id.value}`)
const record = computed(() => data.value?.success ? data.value.data : null)
const original = computed(() => record.value?.draft ? insuranceReviewValues(record.value.draft) : null)
const approvalBlock = computed(() => {
  if (record.value?.draft?.normalizationVersion === LEGACY_INSURANCE_NORMALIZATION_VERSION) {
    return 'Approval requires a source draft with the current PDF normalization.'
  }
  const saved = record.value?.review.corrected ?? original.value
  if (!saved?.memberId || !saved.groupNumber) return 'Resolve both missing identifiers against the verified source before approval.'
  return undefined
})
const downloadError = ref('')
const sourceError = ref('')
const pages = ref<{ page: number, text: string }[]>([])
const loading = ref(false)
const currentPage = ref(1)
const selected = ref<InsuranceEvidence>()
const sourceText = computed(() => pages.value.find(item => item.page === currentPage.value)?.text ?? '')
const panel = useTemplateRef('sourcePanel')
const mark = useTemplateRef('highlight')

const tierLabels: Record<keyof InsuranceValues['inNetwork'], string> = {
  annualMaximumCents: 'Annual maximum', individualDeductibleCents: 'Individual deductible',
  familyDeductibleCents: 'Family deductible', preventivePct: 'Preventive', basicPct: 'Basic',
  majorPct: 'Major', orthodonticPct: 'Orthodontic',
}
const details = computed(() => {
  const draft = record.value?.draft
  return draft
    ? [
        ['provider', 'Carrier', draft.provider], ['planName', 'Plan', draft.planName],
        ['memberName', 'Member', draft.memberName], ['memberId', 'Member ID', draft.memberId],
        ['groupNumber', 'Group number', draft.groupNumber], ['planType', 'Plan type', draft.planType],
        ['otherPlanTypeLabel', 'Other plan label', draft.otherPlanTypeLabel],
        ['effectiveDate', 'Effective date', draft.effectiveDate],
        ['benefitPeriod.start', 'Benefit start', draft.benefitPeriod.start], ['benefitPeriod.end', 'Benefit end', draft.benefitPeriod.end],
        ['currency', 'Currency', draft.currency], ['waitingPeriod', 'Waiting period', draft.waitingPeriod],
        ['frequencyLimits', 'Frequency limits', draft.frequencyLimits?.join('; ') ?? draft.frequencyLimits],
        ['exclusions', 'Exclusions', draft.exclusions?.join('; ') ?? draft.exclusions],
      ]
    : []
})

function displayTier(field: keyof InsuranceValues['inNetwork'], value: number | null, currency: string | null) {
  if (value === null) return 'Not specified'
  if (field.endsWith('Pct')) return `${value}%`
  if (!currency) return `${value} cents (currency unspecified)`
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value / 100)
}

async function loadSource() {
  const requestId = id.value
  loading.value = true
  sourceError.value = ''
  try {
    const reply = await clinicalRequest<{ pages: typeof pages.value }>(`/api/insurance/${id.value}/source`)
    if (id.value === requestId) pages.value = reply.pages
  }
  catch (cause) {
    if (id.value === requestId) sourceError.value = cause instanceof Error ? cause.message : 'The source is unavailable.'
  }
  finally {
    if (id.value === requestId) loading.value = false
  }
}

watch(() => record.value?.source.id, () => {
  if (import.meta.client && record.value?.source.sourceAvailable) {
    pages.value = []
    currentPage.value = 1
    selected.value = undefined
    void loadSource()
  }
}, { immediate: true })

async function jump(item: InsuranceEvidence) {
  if (!pages.value.length && !loading.value) await loadSource()
  currentPage.value = item.page
  selected.value = item
  await nextTick()
  panel.value?.focus({ preventScroll: true })
  mark.value?.scrollIntoView({ block: 'nearest' })
}

async function download() {
  downloadError.value = ''
  try {
    const result = await clinicalRequest<{ downloadUrl: string }>(`/api/documents/${record.value?.documentId}/download-url`)
    window.location.assign(result.downloadUrl)
  }
  catch (cause) {
    downloadError.value = cause instanceof Error ? cause.message : 'Download unavailable.'
  }
}
</script>

<template>
  <section class="space-y-5">
    <NuxtLink
      to="/insurance"
      class="text-sm text-teal-800 underline"
    >Insurance processing</NuxtLink>
    <h1 class="text-2xl font-bold">
      Insurance draft
    </h1>
    <CommonStatusMessage
      v-if="status === 'pending' && !record"
      kind="loading"
      title="Loading insurance draft…"
    />
    <CommonStatusMessage
      v-else-if="!record"
      kind="error"
      title="Insurance draft unavailable"
    />
    <template v-else>
      <p>{{ record.patientCode }} · {{ record.patientName }} · {{ record.filename }}</p>
      <div
        v-if="record.requiresReview"
        class="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950"
      >
        <strong>{{ workflowLabels[record.status] }}</strong> · {{ record.provider === 'openai' ? 'Generated with OpenAI' : 'Simulated AI output' }}
      </div>
      <p v-if="!record.draft">
        This foundation record has no structured insurance draft.
      </p>
      <p
        v-if="record.draft?.normalizationVersion === LEGACY_INSURANCE_NORMALIZATION_VERSION"
        class="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950"
      >
        This draft used an earlier PDF parser that could swap network tier values. Generate a new draft from the original PDF before relying on these amounts.
      </p>
      <div
        v-if="record.draft"
        class="grid min-w-0 items-start gap-4 xl:grid-cols-2"
      >
        <section
          ref="sourcePanel"
          tabindex="-1"
          aria-label="Verified PDF source"
          class="min-w-0 rounded-md border bg-white p-4"
        >
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-lg font-bold">
              Verified PDF source
            </h2>
            <button
              type="button"
              class="text-teal-800 underline"
              @click="download"
            >
              Download PDF
            </button>
          </div>
          <p
            v-if="downloadError"
            role="alert"
          >
            {{ downloadError }}
          </p>
          <p
            v-if="loading"
            role="status"
          >
            Reading verified source…
          </p>
          <p
            v-else-if="sourceError"
            role="alert"
          >
            {{ sourceError }} <button
              type="button"
              class="underline"
              @click="loadSource"
            >
              Try again
            </button>
          </p>
          <template v-else-if="pages.length">
            <label>
              Source page
              <select
                v-model="currentPage"
                class="rounded border p-1"
                @change="selected = undefined"
              >
                <option
                  v-for="item in pages"
                  :key="item.page"
                  :value="item.page"
                >{{ item.page }}</option>
              </select>
            </label>
            <pre class="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-3 text-sm"><template v-if="selected">{{ sourceText.slice(0, selected.startOffset) }}<mark ref="highlight">{{ sourceText.slice(selected.startOffset, selected.endOffset) }}</mark>{{ sourceText.slice(selected.endOffset) }}</template><template v-else>{{ sourceText || 'No readable text on this page.' }}</template></pre>
          </template>
        </section>
        <section class="min-w-0 space-y-4 rounded-md border bg-white p-4">
          <h2 class="text-lg font-bold">
            Original AI extracted fields
          </h2>
          <dl class="space-y-2 break-words">
            <div
              v-for="[path, label, value] in details"
              :key="String(path)"
              class="grid gap-1 sm:grid-cols-2"
            >
              <dt class="font-medium">
                {{ label }}
              </dt>
              <dd>{{ value === '' ? 'Explicitly none' : value ?? 'Not specified' }}</dd>
            </div>
          </dl>
          <table class="w-full table-fixed break-words text-left text-sm">
            <thead>
              <tr class="border-b">
                <th
                  scope="col"
                  class="p-1"
                >
                  Benefit
                </th><th
                  scope="col"
                  class="p-1"
                >
                  In-network
                </th><th
                  scope="col"
                  class="p-1"
                >
                  Out-of-network
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(label, key) in tierLabels"
                :key="key"
                class="border-b"
              >
                <th
                  scope="row"
                  class="p-1 font-medium"
                >
                  {{ label }}
                </th>
                <td class="p-1">
                  {{ displayTier(key, record.draft.inNetwork[key], record.draft.currency) }}
                </td>
                <td class="p-1">
                  {{ displayTier(key, record.draft.outOfNetwork[key], record.draft.currency) }}
                </td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="record.warnings.length"
            class="rounded-md bg-amber-50 p-3 text-amber-950"
          >
            <h3 class="font-bold">
              Review warnings
            </h3>
            <ul class="mt-1 list-disc break-words pl-5 text-sm">
              <li
                v-for="(warning, index) in record.warnings"
                :key="index"
              >
                <strong class="capitalize">{{ warning.severity }}</strong> · {{ warning.fieldPath }} {{ warning.message }}
              </li>
            </ul>
          </div>
          <div class="space-y-2">
            <h3 class="font-bold">
              Source evidence
            </h3>
            <ul
              v-for="(items, path) in record.evidence"
              :key="path"
              class="space-y-1"
            >
              <li
                v-for="item in items"
                :key="`${item.page}:${item.startOffset}`"
              >
                <button
                  type="button"
                  class="w-full break-words rounded border p-2 text-left text-sm hover:bg-slate-50"
                  @click="jump(item)"
                >
                  <span class="block text-teal-800">{{ item.fieldPath }} · Page {{ item.page }}</span>
                  {{ item.quote }}
                </button>
              </li>
            </ul>
          </div>
        </section>
      </div>
      <p class="text-sm text-slate-700">
        Synthetic insurance information does not establish eligibility, coverage, or payment.
      </p>
      <ReviewsRecordReview
        category="insurance"
        :status="record.status"
        :version="record.version"
        :original="original"
        :review="record.review"
        :source-available="record.source.sourceAvailable"
        :warnings="record.warnings"
        :approval-block="approvalBlock"
        :endpoint="`/api/insurance/${record.id}`"
        :reload="async () => { await refresh() }"
      >
        <template #editor="{ payload, update }">
          <ReviewsInsuranceEditor
            :model-value="payload"
            @update:model-value="update"
          />
        </template>
        <template #preview="{ payload }">
          <ReviewsInsuranceEditor
            :model-value="payload"
            readonly
          />
        </template>
      </ReviewsRecordReview>
    </template>
  </section>
</template>
