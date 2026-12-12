<script setup lang="ts">
import { clinicalStatus } from '#shared/schemas/clinical'
import type { ClinicalSummary } from '#shared/types/clinical'
import type { Pagination } from '#shared/types/domain'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'clinical'] })
useHead({ title: 'Clinical notes | DentAssist AI' })

const patientId = ref('')
const selectedStatus = ref('')
const page = ref(1)
watch([patientId, selectedStatus], () => {
  page.value = 1
})
const { data, status, refresh } = useApiGet<{ items: ClinicalSummary[], pagination: Pagination }>(
  'clinical-notes', '/api/clinical-notes', () => ({
    page: page.value, patientId: patientId.value || undefined, status: selectedStatus.value || undefined,
  }),
)
const result = computed(() => data.value?.success ? data.value.data : null)
const failure = computed(() => data.value?.success === false ? data.value.error.message : '')
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold">
        Clinical notes
      </h1>
      <NuxtLink
        to="/clinical-notes/new"
        class="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
      >
        New clinical draft
      </NuxtLink>
    </div>
    <div class="my-5 grid gap-4 sm:grid-cols-2">
      <ClinicalPatientSelect
        v-model="patientId"
        label="Filter by patient"
      />
      <label class="block text-sm font-semibold">
        Status
        <select
          v-model="selectedStatus"
          class="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
        >
          <option value="">All statuses</option>
          <option
            v-for="option in clinicalStatus.options"
            :key="option"
            :value="option"
          >
            {{ option.replaceAll('_', ' ') }}
          </option>
        </select>
      </label>
    </div>
    <CommonStatusMessage
      v-if="status === 'pending'"
      kind="loading"
      title="Loading clinical notes…"
    />
    <CommonStatusMessage
      v-else-if="failure || status === 'error'"
      kind="error"
      title="Clinical notes unavailable"
      :message="failure"
    >
      <button
        type="button"
        class="text-sm underline"
        @click="() => refresh()"
      >
        Try again
      </button>
    </CommonStatusMessage>
    <CommonStatusMessage
      v-else-if="!result?.items.length"
      kind="empty"
      title="No clinical notes match"
    />
    <ul
      v-else
      class="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white"
    >
      <li
        v-for="note in result.items"
        :key="note.id"
      >
        <NuxtLink
          :to="`/clinical-notes/${note.id}`"
          class="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-slate-50"
        >
          <span class="font-medium text-teal-800">SOAP draft · {{ note.createdAt.slice(0, 10) }}</span>
          <span class="rounded-full bg-amber-50 px-3 py-1 text-sm capitalize text-amber-900">{{ note.status.replaceAll('_', ' ') }}</span>
        </NuxtLink>
      </li>
    </ul>
    <nav
      v-if="page > 1 || (result?.pagination.totalPages ?? 0) > 1"
      aria-label="Clinical note pagination"
      class="mt-4 flex items-center gap-3"
    >
      <button
        type="button"
        :disabled="page <= 1"
        class="rounded border px-3 py-1 disabled:opacity-50"
        @click="page--"
      >
        Previous
      </button>
      <span class="text-sm">Page {{ page }}</span>
      <button
        type="button"
        :disabled="page >= (result?.pagination.totalPages ?? 0)"
        class="rounded border px-3 py-1 disabled:opacity-50"
        @click="page++"
      >
        Next
      </button>
    </nav>
  </div>
</template>
