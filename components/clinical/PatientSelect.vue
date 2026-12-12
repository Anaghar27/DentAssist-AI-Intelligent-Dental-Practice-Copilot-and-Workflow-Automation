<script setup lang="ts">
import type { PatientListData } from '#shared/types/domain'

const model = defineModel<string>({ required: true })
defineProps<{ label: string, required?: boolean, disabled?: boolean }>()
const { data, status, refresh } = useApiGet<PatientListData>('clinical-patient-options', '/api/patients', () => ({ pageSize: 100 }))
const patients = computed(() => data.value?.success ? data.value.data.items : [])
const failure = computed(() => status.value === 'error' || data.value?.success === false)
</script>

<template>
  <div>
    <label class="block text-sm font-semibold">
      {{ label }}
      <select
        v-model="model"
        class="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
        :required
        :disabled="disabled || status === 'pending' || failure"
      >
        <option value="">
          {{ status === 'pending' ? 'Loading patients…' : required ? 'Select a patient' : 'All patients' }}
        </option>
        <option
          v-for="patient in patients"
          :key="patient.id"
          :value="patient.id"
        >
          {{ patient.patientCode }} · {{ patient.displayName }}
        </option>
      </select>
    </label>
    <button
      v-if="failure"
      type="button"
      class="mt-2 text-sm text-red-800 underline"
      @click="() => refresh()"
    >
      Patient list unavailable. Retry
    </button>
  </div>
</template>
