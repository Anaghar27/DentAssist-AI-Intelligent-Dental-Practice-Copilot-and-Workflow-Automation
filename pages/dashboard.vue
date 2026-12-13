<script setup lang="ts">
import { hasCapability } from '#shared/permissions'
import type { DashboardStats } from '#shared/types/review'
import { ROLE_LABELS } from '#shared/types/roles'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Dashboard | DentAssist AI' })

const { profile } = useStaffProfile()
const firstName = computed(() => profile.value?.fullName.split(' ')[0] ?? '')

const { data, status, refresh } = useApiGet<DashboardStats>('dashboard-stats', '/api/dashboard/stats')
const metrics = computed(() => data.value?.success ? data.value.data : undefined)
const error = computed(() => status.value === 'error' || data.value?.success === false)
const cards = [
  { key: 'documentsProcessed', label: 'Documents processed', description: 'Verified sources with generated results.' },
  { key: 'pendingReviews', label: 'Pending reviews', description: 'Draft workflows awaiting review.' },
  { key: 'needsRevision', label: 'Needs revision', description: 'Workflows marked for revision.' },
  { key: 'approvedOutputs', label: 'Approved outputs', description: 'Workflows with a matching approval snapshot.' },
  { key: 'failures', label: 'Failures', description: 'Workflows that ended in failure.' },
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

    <section
      v-if="metrics"
      class="mt-8 space-y-3"
      aria-label="Recent activity"
    >
      <h2 class="font-semibold text-slate-900">
        Recent workflow activity
      </h2>
      <ReviewsWorkflowItems
        v-if="metrics.activity.length"
        :items="metrics.activity"
      />
      <p
        v-else
        class="text-sm text-slate-600"
      >
        No workflow activity yet.
      </p>
    </section>

    <section
      v-if="profile"
      class="mt-8 space-y-3 rounded-lg border border-slate-200 bg-white p-5"
      aria-label="Quick links"
    >
      <h2 class="font-semibold text-slate-900">
        Quick links
      </h2>
      <div class="flex flex-wrap gap-4 text-sm font-semibold text-teal-800">
        <NuxtLink
          v-if="hasCapability(profile.role, 'clinical:read')"
          to="/clinical-notes/new"
          class="underline"
        >New clinical draft</NuxtLink>
        <NuxtLink
          v-if="hasCapability(profile.role, 'insurance:read')"
          to="/insurance/new"
          class="underline"
        >New insurance draft</NuxtLink>
        <NuxtLink
          to="/reviews"
          class="underline"
        >Review queue</NuxtLink>
        <NuxtLink
          v-if="hasCapability(profile.role, 'audit:read')"
          to="/audit"
          class="underline"
        >Audit log</NuxtLink>
      </div>
    </section>
  </div>
</template>
