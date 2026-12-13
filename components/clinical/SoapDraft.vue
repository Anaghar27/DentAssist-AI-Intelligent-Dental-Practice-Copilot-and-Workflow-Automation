<script setup lang="ts">
import type { ClinicalWarning, SourceEvidence } from '#shared/schemas/clinical'

import type { ReviewedClinical } from '#shared/schemas/review'

const props = defineProps<{
  draft: ReviewedClinical
  evidence: SourceEvidence[]
  warnings: ClinicalWarning[]
}>()

const groups = computed(() => [
  { title: 'Subjective', entries: [
    { label: 'Chief complaint', value: props.draft.subjective.chiefComplaint },
    { label: 'Duration', value: props.draft.subjective.duration },
  ] },
  { title: 'Objective', entries: props.draft.objective.map(value => ({ label: '', value })) },
  { title: 'Assessment', entries: [{ label: '', value: props.draft.assessment }] },
  { title: 'Plan', entries: props.draft.plan.map(value => ({ label: '', value })) },
])
</script>

<template>
  <div class="space-y-4 break-words">
    <section
      v-for="group in groups"
      :key="group.title"
    >
      <h3 class="font-semibold">
        {{ group.title }}
      </h3>
      <ul class="mt-1 space-y-1 text-sm text-slate-700">
        <li
          v-for="(entry, index) in group.entries"
          :key="index"
        >
          <span
            v-if="entry.label"
            class="font-medium"
          >{{ entry.label }} · </span>{{ entry.value ?? 'Not stated' }}
        </li>
        <li v-if="!group.entries.length">
          Not stated
        </li>
      </ul>
    </section>
    <section v-if="draft.missingInformation.length">
      <h3 class="font-semibold">
        Missing information
      </h3>
      <ul class="ml-4 mt-1 list-disc text-sm text-slate-700">
        <li
          v-for="missing in draft.missingInformation"
          :key="missing"
        >
          {{ missing }}
        </li>
      </ul>
    </section>
    <section v-if="warnings.length">
      <h3 class="font-semibold text-amber-900">
        Review warnings
      </h3>
      <ul class="ml-4 mt-1 list-disc text-sm text-amber-900">
        <li
          v-for="(warning, index) in warnings"
          :key="index"
        >
          {{ warning.message }}
        </li>
      </ul>
    </section>
    <section v-if="evidence.length">
      <h3 class="font-semibold">
        Source evidence
      </h3>
      <dl class="mt-2 space-y-2 text-sm">
        <div
          v-for="item in evidence"
          :key="item.field"
          class="rounded border border-slate-200 p-2"
        >
          <dt class="font-mono text-xs text-slate-600">
            {{ item.field }} · {{ item.start }}–{{ item.end }}
          </dt>
          <dd>
            <q>{{ item.quote }}</q>
          </dd>
        </div>
      </dl>
    </section>
  </div>
</template>
