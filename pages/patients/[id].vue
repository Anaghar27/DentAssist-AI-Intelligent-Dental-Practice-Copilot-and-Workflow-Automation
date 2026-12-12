<script setup lang="ts">
import type { PatientSummary } from '#shared/types/domain'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })

const route = useRoute()
const id = computed(() => String(route.params.id))

const { data, status, refresh } = useApiGet<PatientSummary>(
  () => `patient-${id.value}`,
  () => `/api/patients/${encodeURIComponent(id.value)}`,
)

const patient = computed(() => (data.value?.success ? data.value.data : null))
const failure = computed(() => (data.value && !data.value.success ? data.value.error : null))

useHead(() => ({ title: `${patient.value?.displayName ?? 'Patient'} | DentAssist AI` }))
</script>

<template>
  <div>
    <NuxtLink
      to="/patients"
      class="text-sm font-medium text-teal-800 hover:underline"
    >
      ← All patients
    </NuxtLink>

    <div class="mt-4">
      <CommonStatusMessage
        v-if="status === 'pending' && !patient"
        kind="loading"
        title="Loading patient…"
      />
      <CommonStatusMessage
        v-else-if="failure?.code === 'NOT_FOUND' || failure?.code === 'BAD_REQUEST'"
        kind="empty"
        title="Patient not found"
        message="This patient does not exist or is not available to you."
      />
      <CommonStatusMessage
        v-else-if="failure || status === 'error'"
        kind="error"
        title="Patient unavailable"
        :message="failure?.message ?? 'The patient could not be loaded.'"
      >
        <button
          type="button"
          class="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium hover:bg-red-100"
          @click="() => refresh()"
        >
          Try again
        </button>
      </CommonStatusMessage>

      <article
        v-else-if="patient"
        class="rounded-lg border border-slate-200 bg-white p-6"
        data-testid="patient-detail"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <h1 class="text-2xl font-bold text-slate-900">
            {{ patient.displayName }}
          </h1>
          <span class="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
            Fictional patient
          </span>
        </div>
        <dl class="mt-6 grid gap-4 sm:grid-cols-3">
          <div>
            <dt class="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Patient code
            </dt>
            <dd class="mt-1 font-mono text-sm text-slate-900">
              {{ patient.patientCode }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Age group
            </dt>
            <dd class="mt-1 text-sm capitalize text-slate-900">
              {{ patient.ageGroup ?? 'Not recorded' }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Record created
            </dt>
            <dd class="mt-1 text-sm text-slate-900">
              {{ new Date(patient.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) }}
            </dd>
          </div>
        </dl>
        <p class="mt-6 text-sm text-slate-500">
          Clinical and insurance documents for this patient will appear here in later milestones.
        </p>
      </article>
    </div>
  </div>
</template>
