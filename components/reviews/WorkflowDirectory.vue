<script setup lang="ts">
import { canReadCategory, type RecordCategory } from '#shared/permissions'
import { workflowLabels } from '#shared/review-presentation'
import type { WorkflowList } from '#shared/types/review'

const props = defineProps<{ pending?: boolean }>()
const { profile } = useStaffProfile()
const categories: RecordCategory[] = ['clinical', 'insurance']
const availableTypes = computed(() => categories.filter(type => profile.value && canReadCategory(profile.value.role, type)))
const type = ref('')
const selectedStatus = ref('')
const page = ref(1)
const statusOptions = computed(() => props.pending ? ['pending_review', 'needs_revision'] as const : Object.keys(workflowLabels) as (keyof typeof workflowLabels)[])
const query = () => ({ page: page.value, type: type.value || undefined, status: selectedStatus.value || undefined })
const endpoint = props.pending ? '/api/reviews/pending' : '/api/workflows'
const { data, status, refresh } = useApiGet<WorkflowList>(endpoint, endpoint, query)
const result = computed(() => data.value?.success ? data.value.data : null)

watch([type, selectedStatus], () => {
  page.value = 1
})
</script>

<template>
  <section class="space-y-4">
    <h1 class="text-2xl font-bold">
      {{ pending ? 'Review queue' : 'Workflows' }}
    </h1>
    <div class="flex flex-wrap gap-3">
      <label class="grid gap-1 text-sm font-medium">Category
        <select
          v-model="type"
          class="rounded border border-slate-300 p-2"
        >
          <option value="">All visible categories</option>
          <option
            v-for="category in availableTypes"
            :key="category"
            :value="category"
            class="capitalize"
          >{{ category }}</option>
        </select>
      </label>
      <label class="grid gap-1 text-sm font-medium">Status
        <select
          v-model="selectedStatus"
          class="rounded border border-slate-300 p-2"
        >
          <option value="">All statuses</option>
          <option
            v-for="state in statusOptions"
            :key="state"
            :value="state"
          >{{ workflowLabels[state] }}</option>
        </select>
      </label>
    </div>
    <CommonStatusMessage
      v-if="status === 'pending'"
      kind="loading"
      title="Loading workflows…"
    />
    <CommonStatusMessage
      v-else-if="!result"
      kind="error"
      title="Workflows unavailable"
    >
      <button
        type="button"
        class="underline"
        @click="() => refresh()"
      >
        Try again
      </button>
    </CommonStatusMessage>
    <template v-else>
      <p
        role="status"
        class="text-sm text-slate-700"
      >
        {{ result.pagination.total }} {{ result.pagination.total === 1 ? 'workflow' : 'workflows' }}
      </p>
      <ReviewsWorkflowItems
        v-if="result.items.length"
        :items="result.items"
      />
      <p
        v-else
        class="text-sm text-slate-700"
      >
        No workflows on this page.
      </p>
      <div
        v-if="page > 1 || result.pagination.totalPages > 1"
        class="flex gap-3"
      >
        <button
          type="button"
          class="rounded border px-3 py-2 text-sm disabled:opacity-50"
          :disabled="page === 1"
          @click="page--"
        >
          Previous
        </button>
        <button
          type="button"
          class="rounded border px-3 py-2 text-sm disabled:opacity-50"
          :disabled="page >= result.pagination.totalPages"
          @click="page++"
        >
          Next
        </button>
      </div>
    </template>
  </section>
</template>
