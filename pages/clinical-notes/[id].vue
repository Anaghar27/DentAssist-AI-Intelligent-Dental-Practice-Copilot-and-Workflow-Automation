<script setup lang="ts">
import { clinicalReviewValues } from '#shared/schemas/review'
import { workflowLabels } from '#shared/review-presentation'
import type { ClinicalNote } from '#shared/types/clinical'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'clinical'] })
useHead({ title: 'Clinical draft | DentAssist AI' })
const route = useRoute()
const id = computed(() => String(route.params.id))
const { data, status, refresh } = useApiGet<ClinicalNote>(
  () => `clinical-note-${id.value}`,
  () => `/api/clinical-notes/${encodeURIComponent(id.value)}`,
)
const note = computed(() => data.value?.success ? data.value.data : null)
const original = computed(() => note.value?.generatedNote ? clinicalReviewValues(note.value.generatedNote) : null)
const source = ref('')
const sourceError = ref('')
const loadingSource = ref(false)

watch(() => note.value?.source.id, async (documentId, _, cleanup) => {
  source.value = ''
  sourceError.value = ''
  loadingSource.value = false
  if (import.meta.server || !documentId || !note.value?.source.sourceAvailable) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  loadingSource.value = true
  try {
    const { downloadUrl } = await clinicalRequest<{ downloadUrl: string }>(`/api/documents/${documentId}/download-url`)
    const response = await fetch(downloadUrl, { credentials: /^\/api\/demo\/source\/[a-f0-9-]{36}$/.test(downloadUrl) ? 'same-origin' : 'omit', signal: controller.signal, cache: 'no-store', redirect: 'error' })
    if (!response.ok) throw new Error('Source bytes are unavailable.')
    const text = await response.text()
    if (!controller.signal.aborted) source.value = text
  }
  catch {
    if (!controller.signal.aborted) sourceError.value = 'The verified source could not be loaded.'
  }
  finally {
    if (!controller.signal.aborted) loadingSource.value = false
  }
}, { immediate: true })
</script>

<template>
  <div>
    <NuxtLink
      to="/clinical-notes"
      class="text-sm text-teal-800 underline"
    >
      Clinical notes
    </NuxtLink>
    <h1 class="mt-3 text-2xl font-bold">
      Clinical note
    </h1>
    <CommonStatusMessage
      v-if="status === 'pending' && !note"
      class="mt-4"
      kind="loading"
      title="Loading draft…"
    />
    <CommonStatusMessage
      v-else-if="!note"
      class="mt-4"
      kind="error"
      title="Clinical draft unavailable"
    >
      <button
        type="button"
        class="text-sm underline"
        @click="() => refresh()"
      >
        Try again
      </button>
    </CommonStatusMessage>
    <template v-else>
      <p
        v-if="note.requiresReview"
        class="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900"
        data-testid="pending-review"
      >
        {{ workflowLabels[note.status] }} · This draft requires clinical review and is not final.
      </p>
      <p
        v-if="note.provider === 'mock'"
        class="mt-2 text-sm text-slate-600"
      >
        Simulated AI output
      </p>
      <p
        v-else-if="note.provider === 'openai'"
        class="mt-2 text-sm text-slate-600"
      >
        Generated with OpenAI
      </p>
      <div class="mt-5 grid items-start gap-4 lg:grid-cols-2">
        <section
          class="min-w-0 rounded-md border border-slate-200 bg-white p-4"
          data-testid="verified-source"
        >
          <h2 class="text-lg font-semibold">
            Verified source
          </h2>
          <p
            v-if="loadingSource"
            role="status"
            class="mt-3 text-sm"
          >
            Loading source…
          </p>
          <p
            v-else-if="sourceError || !note.source.sourceAvailable"
            class="mt-3 text-sm"
            :role="sourceError ? 'alert' : undefined"
          >
            {{ sourceError || 'Source bytes are unavailable for this foundation record.' }}
          </p>
          <pre
            v-else
            class="mt-3 max-h-[36rem] overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-3 text-sm"
          >{{ source }}</pre>
        </section>
        <section class="min-w-0 rounded-md border border-slate-200 bg-white p-4">
          <h2 class="mb-3 text-lg font-semibold">
            Original AI SOAP draft
          </h2>
          <ClinicalSoapDraft
            v-if="note.generatedNote"
            :draft="note.generatedNote"
            :evidence="note.evidence"
            :warnings="note.warnings"
          />
          <p
            v-else
            class="text-sm"
          >
            This foundation record has no structured SOAP draft.
          </p>
        </section>
      </div>
      <ReviewsRecordReview
        category="clinical"
        :status="note.status"
        :version="note.version"
        :original="original"
        :review="note.review"
        :source-available="note.source.sourceAvailable"
        :warnings="note.warnings"
        :endpoint="`/api/clinical-notes/${note.id}`"
        :reload="async () => { await refresh() }"
      >
        <template #editor="{ payload, update }">
          <ReviewsClinicalEditor
            :model-value="payload"
            @update:model-value="update"
          />
        </template>
        <template #preview="{ payload }">
          <ClinicalSoapDraft
            :draft="payload"
            :evidence="[]"
            :warnings="[]"
          />
        </template>
      </ReviewsRecordReview>
    </template>
  </div>
</template>
