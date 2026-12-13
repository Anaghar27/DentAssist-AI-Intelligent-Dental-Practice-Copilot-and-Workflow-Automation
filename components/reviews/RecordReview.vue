<script setup lang="ts" generic="Payload extends object">
import type { RecordCategory } from '#shared/permissions'
import { canReviewCategory } from '#shared/permissions'
import { reviewLabels, workflowLabels } from '#shared/review-presentation'
import type { ClinicalStatus } from '#shared/schemas/clinical'
import { clinicalCorrection, decisionRequest, insuranceCorrection, nextReviewStatus, type ReviewDecision } from '#shared/schemas/review'
import type { ApiResponse } from '#shared/types/api'
import type { ReviewDetail, ReviewResult } from '#shared/types/review'

const props = defineProps<{
  category: RecordCategory
  status: ClinicalStatus
  version: number
  original: Payload | null
  review: ReviewDetail<Payload>
  sourceAvailable: boolean
  warnings: { code: string, message: string, severity?: string }[]
  approvalBlock?: string
  endpoint: string
  reload: () => Promise<void>
}>()

const { profile } = useStaffProfile()
const demo = computed(() => profile.value?.demo === true)
const saved = computed(() => props.review.corrected ?? props.original)
const editor = ref() as Ref<Payload | undefined>
const editVersion = ref(props.version)
const reason = ref('')
const comment = ref('')
const acknowledged = ref<string[]>([])
const decision = ref<ReviewDecision>('approve')
const dialog = useTemplateRef('decisionDialog')
const statusMessage = useTemplateRef('statusMessage')
const conflictMessage = useTemplateRef('conflictMessage')
const busy = ref(false)
const hydrated = ref(false)
onMounted(() => {
  hydrated.value = true
})
const conflict = ref(false)
const message = ref('')
const error = ref('')
const canEdit = computed(() => !!profile.value && canReviewCategory(profile.value.role, props.category)
  && props.sourceAvailable && !!nextReviewStatus(props.status, 'save'))
const dirty = computed(() => JSON.stringify(editor.value) !== JSON.stringify(saved.value))
const hasCorrections = computed(() => props.review.corrected !== null
  && JSON.stringify(props.review.corrected) !== JSON.stringify(props.original))
const warningGroups = computed(() => [...new Set(props.warnings.filter(w => w.severity !== 'blocking').map(w => w.code))]
  .map(code => ({ code, messages: [...new Set(props.warnings.filter(w => w.code === code).map(w => w.message))] })))

function loadEditor(keepEdits = false) {
  if (!keepEdits) {
    editor.value = saved.value ? JSON.parse(JSON.stringify(saved.value)) as Payload : undefined
    reason.value = ''
  }
  editVersion.value = props.version
  conflict.value = false
  error.value = ''
}

watch(() => [props.endpoint, props.version] as const, ([endpoint, version], previous) => {
  if (!previous || previous[0] !== endpoint) loadEditor()
  else if (version !== editVersion.value) conflict.value = true
}, { immediate: true })

async function send(method: 'PATCH' | 'POST', body: object) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    const response = await $fetch<ApiResponse<ReviewResult>>(props.endpoint + (method === 'POST' ? '/review' : ''), {
      method, body, ignoreResponseError: true,
    })
    if (!response.success) {
      error.value = response.error.message
      if (response.error.code === 'CONFLICT') {
        conflict.value = true
        dialog.value?.close()
        await props.reload()
        await nextTick()
        conflictMessage.value?.focus({ preventScroll: true })
      }
      return
    }
    dialog.value?.close()
    await props.reload()
    await nextTick()
    if (props.version !== response.data.version) {
      conflict.value = true
      error.value = 'The action was saved. Load the latest record before continuing.'
      return
    }
    loadEditor()
    message.value = `${workflowLabels[response.data.status]} · Version ${response.data.version} saved.`
    if (method === 'POST') {
      await nextTick()
      statusMessage.value?.focus({ preventScroll: true })
    }
  }
  catch {
    error.value = 'The review request could not be completed. Load the record to check its current version.'
  }
  finally {
    busy.value = false
  }
}

function updateDemoDraft(clearField: boolean) {
  if (!props.original) return
  const change = props.category === 'clinical' ? { plan: [] } : { exclusions: [] }
  editor.value = { ...props.original, ...(clearField ? change : {}) }
}

async function save(intent: 'save' | 'resubmit') {
  const schema = props.category === 'clinical' ? clinicalCorrection : insuranceCorrection
  const result = schema.safeParse({ expectedVersion: editVersion.value, intent, payload: editor.value, correctionReason: demo.value ? 'Compared the synthetic fixture with the draft.' : reason.value })
  if (!result.success) {
    error.value = `Check these fields: ${[...new Set(result.error.issues.map(issue => issue.path.join('.')))].join(', ')}.`
    return
  }
  await send('PATCH', result.data)
}

function confirm(action: ReviewDecision) {
  decision.value = action
  comment.value = ''
  acknowledged.value = []
  error.value = ''
  dialog.value?.showModal()
}

async function decide() {
  const result = decisionRequest.safeParse({
    expectedVersion: editVersion.value, decision: decision.value, comment: demo.value ? 'Reviewed the synthetic fixture.' : comment.value.trim() || undefined,
    acknowledgedWarnings: acknowledged.value,
  })
  if (!result.success) {
    error.value = 'Enter a decision reason of 1–4,000 characters.'
    return
  }
  await send('POST', result.data)
}
</script>

<template>
  <section
    class="mt-5 space-y-4"
    aria-label="Human review"
  >
    <section
      v-if="review.approved && review.approval"
      aria-label="Approved staff snapshot"
      class="space-y-3 rounded-md border border-teal-300 bg-teal-50 p-4"
    >
      <h2 class="text-lg font-semibold">
        Approved staff snapshot
      </h2>
      <p class="text-sm">
        Version {{ review.approval.version }} · {{ review.approval.createdAt.slice(0, 10) }} · Staff-reviewed synthetic record.
      </p>
      <slot
        name="preview"
        :payload="review.approved"
      />
    </section>
    <div
      v-else-if="review.corrected && !canEdit"
      class="space-y-3 rounded-md border bg-white p-4"
    >
      <h2 class="text-lg font-semibold">
        Saved corrections · Not final
      </h2>
      <slot
        name="preview"
        :payload="review.corrected"
      />
    </div>

    <p
      v-if="message"
      ref="statusMessage"
      tabindex="-1"
      role="status"
      class="rounded-md bg-teal-50 p-3 text-teal-950"
    >
      {{ message }}
    </p>
    <div
      v-if="conflict"
      ref="conflictMessage"
      tabindex="-1"
      role="alert"
      class="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-4"
    >
      <p>Latest loaded record: {{ workflowLabels[status] }} · Version {{ version }}. Your local edits are preserved below.</p>
      <button
        type="button"
        class="mr-3 underline"
        @click="reload"
      >
        Refresh latest version
      </button>
      <details
        v-if="version !== editVersion && canEdit && saved"
        class="space-y-2"
      >
        <summary class="cursor-pointer font-medium">
          Compare latest saved values
        </summary>
        <slot
          name="preview"
          :payload="saved"
        />
      </details>
      <template v-if="version !== editVersion && canEdit">
        <button
          type="button"
          class="mr-3 underline"
          @click="loadEditor()"
        >
          Use saved values
        </button>
        <button
          type="button"
          class="underline"
          @click="loadEditor(true)"
        >
          Keep local values for a new save
        </button>
      </template>
    </div>
    <p
      v-if="error"
      role="alert"
      class="text-sm text-red-800"
    >
      {{ error }}
    </p>

    <section
      v-if="editor && (canEdit || conflict)"
      class="space-y-4 rounded-md border bg-white p-4"
    >
      <h2 class="text-lg font-semibold">
        Human corrections
      </h2>
      <p class="text-sm text-slate-700">
        Compare changes with the verified source. Original AI evidence applies to the AI draft. Document the source location or flag any unsupported correction in your reason.
      </p>
      <p
        v-if="hasCorrections || dirty"
        class="rounded-md bg-amber-50 p-2 text-sm text-amber-950"
      >
        Changed fields need manual source verification before approval.
      </p>
      <div
        v-if="demo"
        class="space-y-2"
      >
        <div class="flex flex-wrap gap-3">
          <button
            type="button"
            class="rounded border px-3 py-2 text-sm"
            :disabled="!hydrated || busy || conflict || !canEdit"
            @click="updateDemoDraft(true)"
          >
            {{ category === 'clinical' ? 'Clear plan items' : 'Clear exclusions' }}
          </button>
          <button
            type="button"
            class="rounded border px-3 py-2 text-sm"
            :disabled="!hydrated || busy || conflict || !canEdit"
            @click="updateDemoDraft(false)"
          >
            Restore fixture values
          </button>
        </div>
        <slot
          name="preview"
          :payload="editor"
        />
      </div>
      <fieldset
        v-else
        :disabled="!hydrated || busy || conflict || !canEdit"
      >
        <slot
          name="editor"
          :payload="editor"
          :update="(value: Payload) => editor = value"
        />
      </fieldset>
      <label
        v-if="canEdit && !demo"
        class="grid gap-1 text-sm font-medium"
      >
        Correction reason or source reference
        <textarea
          v-model="reason"
          class="rounded border border-slate-300 p-2"
          maxlength="4000"
          :disabled="!hydrated || conflict || busy"
        />
      </label>
      <div
        v-if="canEdit"
        class="flex flex-wrap gap-2"
      >
        <button
          type="button"
          class="rounded bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          :disabled="!hydrated || busy || conflict"
          @click="save('save')"
        >
          Save corrections
        </button>
        <button
          v-if="nextReviewStatus(status, 'resubmit')"
          type="button"
          class="rounded border px-3 py-2 text-sm font-semibold disabled:opacity-50"
          :disabled="!hydrated || busy || conflict"
          @click="save('resubmit')"
        >
          Resubmit for review
        </button>
      </div>
      <div
        v-if="canEdit && nextReviewStatus(status, 'approve')"
        class="space-y-2 border-t border-slate-200 pt-3"
      >
        <p
          v-if="dirty"
          class="text-sm"
        >
          Save your changes before recording a decision.
        </p>
        <p
          v-if="approvalBlock"
          class="text-sm text-amber-900"
        >
          {{ approvalBlock }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="action in ['approve', 'request_revision', 'reject'] as const"
            :key="action"
            type="button"
            class="rounded border px-3 py-2 text-sm font-semibold disabled:opacity-50"
            :disabled="!hydrated || busy || dirty || conflict || (action === 'approve' && !!approvalBlock)"
            @click="confirm(action)"
          >
            {{ reviewLabels[action] }}
          </button>
        </div>
      </div>
    </section>

    <dialog
      ref="decisionDialog"
      aria-label="Confirm review decision"
      class="max-h-[90vh] w-[min(32rem,90vw)] overflow-y-auto rounded-lg isolation-auto p-5 shadow-xl backdrop:bg-slate-950/50"
      @cancel.prevent="!busy && dialog?.close()"
    >
      <form
        class="space-y-4"
        @submit.prevent="decide"
      >
        <h2 class="text-lg font-semibold">
          {{ reviewLabels[decision] }} version {{ editVersion }}
        </h2>
        <p
          v-if="decision === 'approve'"
          class="text-sm"
        >
          Confirm that you compared the saved version with the verified source and reviewed the warnings.
        </p>
        <label
          v-for="warning in decision === 'approve' ? warningGroups : []"
          :key="warning.code"
          class="flex gap-2 text-sm"
        >
          <input
            v-model="acknowledged"
            type="checkbox"
            :value="warning.code"
            required
          >
          <span>{{ warning.messages.join(' ') }}</span>
        </label>
        <label
          v-if="!demo"
          class="grid gap-1 text-sm"
        >
          {{ decision === 'approve' ? 'Decision comment (optional)' : 'Decision reason (required)' }}
          <textarea
            v-model="comment"
            :required="decision !== 'approve'"
            maxlength="4000"
            class="rounded border border-slate-300 p-2"
          />
        </label>
        <p
          v-if="error"
          role="alert"
          class="text-sm text-red-800"
        >
          {{ error }}
        </p>
        <div class="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            autofocus
            class="rounded border px-3 py-2 text-sm"
            :disabled="busy"
            @click="dialog?.close()"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="rounded bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            :disabled="busy"
          >
            Confirm {{ reviewLabels[decision].toLowerCase() }}
          </button>
        </div>
      </form>
    </dialog>

    <section
      class="space-y-3 rounded-md border bg-white p-4"
      aria-label="Review history"
    >
      <h2 class="text-lg font-semibold">
        Review history
      </h2>
      <p
        v-if="!review.history.length"
        class="text-sm text-slate-600"
      >
        No review activity yet.
      </p>
      <ol
        v-else
        class="divide-y divide-slate-200"
      >
        <li
          v-for="entry in review.history"
          :key="entry.id"
          class="space-y-1 break-words py-2 text-sm"
        >
          <p class="font-semibold">
            {{ reviewLabels[entry.action] }} · Version {{ entry.previousVersion }} → {{ entry.version }}
          </p>
          <p class="text-slate-600">
            {{ entry.createdAt.slice(0, 10) }} · Staff ID {{ entry.actorId }}
          </p>
          <p
            v-if="entry.reason"
            class="whitespace-pre-wrap"
          >
            {{ entry.reason }}
          </p>
        </li>
      </ol>
    </section>
  </section>
</template>
