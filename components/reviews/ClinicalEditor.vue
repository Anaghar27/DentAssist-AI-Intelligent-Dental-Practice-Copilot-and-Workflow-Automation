<script setup lang="ts">
import type { ReviewedClinical } from '#shared/schemas/review'

const model = defineModel<ReviewedClinical>({ required: true })
const lists = [
  { key: 'objective', label: 'Objective' }, { key: 'plan', label: 'Plan' },
  { key: 'missingInformation', label: 'Missing information' },
] as const
const subjective = [{ key: 'chiefComplaint', label: 'Chief complaint' }, { key: 'duration', label: 'Duration' }] as const
const input = (event: Event) => (event.target as HTMLInputElement).value

function setSubjective(key: keyof ReviewedClinical['subjective'], value: string) {
  model.value = { ...model.value, subjective: { ...model.value.subjective, [key]: value || null } }
}
</script>

<template>
  <div class="grid gap-3 sm:grid-cols-2">
    <label
      v-for="field in subjective"
      :key="field.key"
      class="grid gap-1 text-sm font-medium"
    >
      {{ field.label }}
      <input
        class="rounded border border-slate-300 p-2"
        maxlength="600"
        :value="model.subjective[field.key] ?? ''"
        @input="setSubjective(field.key, input($event))"
      >
    </label>
    <label class="grid gap-1 text-sm font-medium sm:col-span-2">
      Assessment
      <textarea
        class="rounded border border-slate-300 p-2"
        maxlength="600"
        :value="model.assessment ?? ''"
        @input="model = { ...model, assessment: input($event) || null }"
      />
    </label>
    <label
      v-for="field in lists"
      :key="field.key"
      class="grid gap-1 text-sm font-medium sm:col-span-2"
    >
      {{ field.label }} (one item per line)
      <textarea
        class="min-h-20 rounded border border-slate-300 p-2"
        :value="model[field.key].join('\n')"
        @change="model = { ...model, [field.key]: input($event).split('\n').map(line => line.trim()).filter(Boolean) }"
      />
    </label>
  </div>
</template>
