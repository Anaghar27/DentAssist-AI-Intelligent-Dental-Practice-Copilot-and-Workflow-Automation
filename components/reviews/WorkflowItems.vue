<script setup lang="ts">
import { resultLink, workflowLabels } from '#shared/review-presentation'
import type { DashboardActivity, WorkflowItem } from '#shared/types/review'

defineProps<{ items: (WorkflowItem | DashboardActivity)[] }>()

const activityLabels = {
  save: 'Corrections saved', resubmit: 'Resubmitted',
  approve: 'Approved', reject: 'Rejected', request_revision: 'Revision requested',
} as const

function eventLabel(item: WorkflowItem | DashboardActivity) {
  return 'action' in item && item.action ? activityLabels[item.action] : workflowLabels[item.status]
}

function eventTime(item: WorkflowItem | DashboardActivity) {
  return 'eventAt' in item ? item.eventAt : item.updatedAt
}
</script>

<template>
  <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
    <li
      v-for="item in items"
      :key="'eventId' in item ? item.eventId : item.id"
      class="grid gap-1 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4"
    >
      <div>
        <NuxtLink
          v-if="resultLink(item)"
          :to="resultLink(item)"
          class="font-semibold text-teal-800 underline"
        >
          {{ item.type === 'clinical' ? 'Clinical note' : 'Insurance record' }} · {{ item.patientCode }}
        </NuxtLink>
        <span
          v-else
          class="font-semibold"
        >{{ item.type === 'clinical' ? 'Clinical workflow' : 'Insurance workflow' }} · {{ item.patientCode }}</span>
        <p class="text-slate-700">
          {{ eventLabel(item) }} · Version {{ item.version }}
        </p>
      </div>
      <time
        :datetime="eventTime(item)"
        class="text-slate-600"
      >{{ eventTime(item).slice(0, 10) }} {{ eventTime(item).slice(11, 16) }} UTC</time>
    </li>
  </ul>
</template>
