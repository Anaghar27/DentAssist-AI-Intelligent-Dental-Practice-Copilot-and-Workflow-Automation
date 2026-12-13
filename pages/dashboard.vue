<script setup lang="ts">
import type { DashboardMetrics } from '#shared/types/domain'
import { ROLE_LABELS } from '#shared/types/roles'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Dashboard | DentAssist AI' })

const { profile } = useStaffProfile()
const firstName = computed(() => profile.value?.fullName.split(' ')[0] ?? '')

const { data, status, refresh } = useApiGet<DashboardMetrics>('dashboard-metrics', '/api/dashboard/metrics')
const metrics = computed(() => data.value?.success ? data.value.data : undefined)
const error = computed(() => status.value === 'error' || data.value?.success === false)
const cards = [
  { key: 'pendingReviews', label: 'Pending reviews', description: 'Draft workflows awaiting review.' },
  { key: 'documentsInProgress', label: 'Documents in progress', description: 'Pending uploads or documents with work underway.' },
  { key: 'approvedThisWeek', label: 'Approved this week', description: 'Approval decisions since Monday (UTC).' },
  { key: 'needsRevision', label: 'Needs revision', description: 'Workflows marked for revision.' },
] as const

function refreshMetrics() {
  if (document.visibilityState === 'visible') void refresh({ dedupe: 'defer' })
}

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(refreshMetrics, 15_000)
  document.addEventListener('visibilitychange', refreshMetrics)
  window.addEventListener('focus', refreshMetrics)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refreshMetrics)
  window.removeEventListener('focus', refreshMetrics)
})
</script>

<template>
  <div>
    <h1 class="text-2xl font-bold text-slate-900">
      Welcome, {{ firstName }}
    </h1>
    <p
      v-if="profile"
      class="mt-1 text-sm text-slate-600"
    >
      Signed in as {{ ROLE_LABELS[profile.role] }}.
    </p>

    <section
      class="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      aria-label="Practice metrics"
    >
      <DashboardStatCard
        v-for="card in cards"
        :key="card.key"
        :label="card.label"
        :value="metrics?.[card.key]"
        :loading="status === 'pending'"
        :description="card.description"
      />
    </section>

    <p
      v-if="error"
      role="alert"
      class="mt-3 text-sm text-red-800"
    >
      Practice metrics are unavailable.
      <button
        type="button"
        class="underline"
        @click="refreshMetrics"
      >
        Retry
      </button>
    </p>

    <section class="mt-8 rounded-lg border border-slate-200 bg-white p-5">
      <h2 class="font-semibold text-slate-900">
        Available now
      </h2>
      <p class="mt-1 text-sm text-slate-600">
        Browse the fictional patient directory. Clinical staff can create draft notes from synthetic transcripts.
      </p>
      <NuxtLink
        to="/patients"
        class="mt-4 inline-block rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
      >
        View patients
      </NuxtLink>
    </section>
  </div>
</template>
