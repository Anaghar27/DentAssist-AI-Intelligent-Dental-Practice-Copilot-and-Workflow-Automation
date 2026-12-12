<script setup lang="ts">
import type { PatientListData } from '#shared/types/domain'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Patients | DentAssist AI' })

const route = useRoute()
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isInteger(value) && value > 0 ? value : 1
})

const { data, status, refresh } = useApiGet<PatientListData>(
  'patients-list',
  '/api/patients',
  () => ({ page: page.value, pageSize: 20 }),
)

const result = computed(() => (data.value?.success ? data.value.data : null))
const errorMessage = computed(() => {
  if (data.value && !data.value.success) return data.value.error.message
  if (status.value === 'error') return 'The patient list could not be loaded.'
  return null
})
</script>

<template>
  <div>
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 class="text-2xl font-bold text-slate-900">
          Patients
        </h1>
        <p class="mt-1 text-sm text-slate-600">
          Read-only directory of fictional patients.
        </p>
      </div>
      <p
        v-if="result"
        class="text-sm text-slate-500"
      >
        {{ result.pagination.total }} fictional patients
      </p>
    </div>

    <div class="mt-6">
      <CommonStatusMessage
        v-if="status === 'pending' && !result"
        kind="loading"
        title="Loading patients…"
      />
      <CommonStatusMessage
        v-else-if="errorMessage"
        kind="error"
        title="Patients unavailable"
        :message="errorMessage"
      >
        <button
          type="button"
          class="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium hover:bg-red-100"
          @click="() => refresh()"
        >
          Try again
        </button>
      </CommonStatusMessage>
      <CommonStatusMessage
        v-else-if="result && result.items.length === 0"
        kind="empty"
        title="No patients to show"
        message="Seed the local database with fictional patients (npm run db:seed)."
      />

      <template v-else-if="result">
        <!-- Mobile: cards -->
        <ul
          class="space-y-2 md:hidden"
          data-testid="patient-cards"
        >
          <li
            v-for="patient in result.items"
            :key="patient.id"
          >
            <NuxtLink
              :to="`/patients/${patient.id}`"
              class="block rounded-lg border border-slate-200 bg-white p-4 hover:border-teal-400"
            >
              <p class="font-medium text-slate-900">
                {{ patient.displayName }}
              </p>
              <p class="mt-1 text-xs text-slate-500">
                {{ patient.patientCode }} · {{ patient.ageGroup ?? 'Age group not recorded' }}
              </p>
            </NuxtLink>
          </li>
        </ul>

        <!-- Desktop: table -->
        <div class="hidden overflow-hidden rounded-lg border border-slate-200 bg-white md:block">
          <table
            class="min-w-full divide-y divide-slate-200 text-sm"
            data-testid="patient-table"
          >
            <thead class="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th
                  scope="col"
                  class="px-4 py-3"
                >
                  Code
                </th>
                <th
                  scope="col"
                  class="px-4 py-3"
                >
                  Name
                </th>
                <th
                  scope="col"
                  class="px-4 py-3"
                >
                  Age group
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr
                v-for="patient in result.items"
                :key="patient.id"
                class="hover:bg-slate-50"
              >
                <td class="px-4 py-3 font-mono text-xs text-slate-600">
                  {{ patient.patientCode }}
                </td>
                <td class="px-4 py-3">
                  <NuxtLink
                    :to="`/patients/${patient.id}`"
                    class="font-medium text-teal-800 hover:underline"
                  >
                    {{ patient.displayName }}
                  </NuxtLink>
                </td>
                <td class="px-4 py-3 capitalize text-slate-600">
                  {{ patient.ageGroup ?? '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <nav
          v-if="result.pagination.totalPages > 1"
          class="mt-4 flex items-center justify-between text-sm"
          aria-label="Pagination"
        >
          <NuxtLink
            v-if="page > 1"
            :to="{ query: { page: page - 1 } }"
            class="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-white"
          >
            Previous
          </NuxtLink>
          <span v-else />
          <span class="text-slate-500">Page {{ result.pagination.page }} of {{ result.pagination.totalPages }}</span>
          <NuxtLink
            v-if="page < result.pagination.totalPages"
            :to="{ query: { page: page + 1 } }"
            class="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-white"
          >
            Next
          </NuxtLink>
          <span v-else />
        </nav>
      </template>
    </div>
  </div>
</template>
