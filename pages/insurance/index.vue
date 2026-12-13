<script setup lang="ts">
import type { InsuranceSummary } from '#shared/types/insurance'
import type { Pagination } from '#shared/types/domain'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'insurance'] })
useHead({ title: 'Insurance processing | DentAssist AI' })

const page = ref(1)
const { data, status, refresh } = useApiGet<{ items: InsuranceSummary[], pagination: Pagination }>(
  'insurance', '/api/insurance', () => ({ page: page.value }),
)
const result = computed(() => data.value?.success ? data.value.data : null)
</script>

<template>
  <section class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold">
        Insurance processing
      </h1>
      <NuxtLink
        to="/insurance/new"
        class="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
      >New insurance draft</NuxtLink>
    </div>
    <CommonStatusMessage
      v-if="status === 'pending'"
      kind="loading"
      title="Loading insurance drafts…"
    />
    <CommonStatusMessage
      v-else-if="status === 'error' || data?.success === false"
      kind="error"
      title="Insurance drafts unavailable"
    >
      <button
        type="button"
        class="underline"
        @click="() => refresh()"
      >
        Try again
      </button>
    </CommonStatusMessage>
    <CommonStatusMessage
      v-else-if="!result?.items.length"
      kind="empty"
      title="No insurance drafts"
    />
    <ul
      v-else
      class="divide-y rounded-md border bg-white"
    >
      <li
        v-for="item in result.items"
        :key="item.id"
      >
        <NuxtLink
          :to="`/insurance/${item.id}`"
          class="grid gap-1 break-words p-4 hover:bg-slate-50 sm:grid-cols-2"
        >
          <span class="font-semibold text-teal-800">{{ item.patientCode }} · {{ item.patientName }}</span>
          <span>{{ item.filename }}</span>
          <span class="text-sm">{{ item.createdAt.slice(0, 10) }} · {{ item.provider ?? 'Foundation' }}</span>
          <span class="text-sm capitalize">{{ item.status.replaceAll('_', ' ') }}</span>
        </NuxtLink>
      </li>
    </ul>
    <nav
      v-if="page > 1 || (result?.pagination.totalPages ?? 0) > 1"
      aria-label="Insurance draft pagination"
      class="flex items-center gap-3"
    >
      <button
        type="button"
        :disabled="page <= 1"
        class="rounded border px-3 py-1 disabled:opacity-50"
        @click="page--"
      >
        Previous
      </button>
      <span>Page {{ page }}</span>
      <button
        type="button"
        :disabled="page >= (result?.pagination.totalPages ?? 0)"
        class="rounded border px-3 py-1 disabled:opacity-50"
        @click="page++"
      >
        Next
      </button>
    </nav>
  </section>
</template>
