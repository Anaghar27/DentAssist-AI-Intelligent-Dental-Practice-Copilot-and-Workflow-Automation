<script setup lang="ts">
import { workflowLabels } from '#shared/review-presentation'
import type { Pagination } from '#shared/types/domain'
import type { AuditItem } from '#shared/types/review'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'audit'] })
useHead({ title: 'Audit log | DentAssist AI' })

const page = ref(1)
const { data, status, refresh } = useApiGet<{ items: AuditItem[], pagination: Pagination }>(
  'audit-log', '/api/audit', () => ({ page: page.value }),
)
const result = computed(() => data.value?.success ? data.value.data : null)
</script>

<template>
  <section class="space-y-4">
    <h1 class="text-2xl font-bold">
      Audit log
    </h1>
    <CommonStatusMessage
      v-if="status === 'pending'"
      kind="loading"
      title="Loading audit events…"
    />
    <CommonStatusMessage
      v-else-if="!result"
      kind="error"
      title="Audit events unavailable"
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
        v-if="!result.items.length"
        class="text-sm text-slate-700"
      >
        No audit events on this page.
      </p>
      <ul
        v-else
        class="divide-y divide-slate-200 rounded-lg border bg-white"
      >
        <li
          v-for="item in result.items"
          :key="item.id"
          class="grid gap-1 break-words p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]"
        >
          <div>
            <p class="font-semibold">
              {{ item.action }} <span v-if="item.type">· {{ item.type }}</span>
            </p>
            <p v-if="item.status">
              {{ workflowLabels[item.status] }} <span v-if="item.changedFields !== null">· {{ item.changedFields }} changed sections</span>
            </p>
            <p>{{ item.resourceType }} {{ item.resourceId }}</p>
            <p>Actor {{ item.actorId ?? 'System' }} <span v-if="item.version !== null">· Version {{ item.previousVersion }} → {{ item.version }}</span></p>
          </div>
          <time :datetime="item.createdAt">{{ item.createdAt.slice(0, 10) }} {{ item.createdAt.slice(11, 16) }} UTC</time>
        </li>
      </ul>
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
