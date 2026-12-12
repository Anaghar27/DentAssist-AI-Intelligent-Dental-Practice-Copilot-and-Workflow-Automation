<script setup lang="ts">
import { ROLE_LABELS } from '#shared/types/roles'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Dashboard | DentAssist AI' })

const { profile } = useStaffProfile()
const firstName = computed(() => profile.value?.fullName.split(' ')[0] ?? '')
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
      <DashboardStatCard label="Pending reviews" />
      <DashboardStatCard label="Documents in progress" />
      <DashboardStatCard label="Approved this week" />
      <DashboardStatCard label="Needs revision" />
    </section>

    <section class="mt-8 rounded-lg border border-slate-200 bg-white p-5">
      <h2 class="font-semibold text-slate-900">
        Available now
      </h2>
      <p class="mt-1 text-sm text-slate-600">
        Browse the fictional patient directory. Documentation, insurance and review workflows are
        planned for later milestones.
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
