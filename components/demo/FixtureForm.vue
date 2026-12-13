<script setup lang="ts">
const props = defineProps<{ category: 'clinical' | 'insurance' }>()
const patientId = ref('')
const busy = ref(false)
const error = ref('')
const key = ref('')

async function generate() {
  if (busy.value || !patientId.value) return
  busy.value = true
  error.value = ''
  key.value ||= crypto.randomUUID()
  try {
    const result = await clinicalRequest<{ id: string }>('/api/demo/generate', {
      category: props.category, patientId: patientId.value, idempotencyKey: key.value,
    })
    await navigateTo(props.category === 'clinical' ? `/clinical-notes/${result.id}` : `/insurance/${result.id}`)
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The demo draft could not be generated.'
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <form
    class="mt-4 space-y-4 rounded border bg-white p-4"
    @submit.prevent="generate"
  >
    <ClinicalPatientSelect
      v-model="patientId"
      label="Synthetic patient"
    />
    <p class="text-sm text-slate-700">
      Source fixture · {{ category === 'clinical' ? 'Example clinical transcript' : 'Cedar benefit summary PDF' }}
    </p>
    <p
      v-if="error"
      class="text-sm text-red-800"
      role="alert"
    >
      {{ error }}
    </p>
    <button
      type="submit"
      class="rounded bg-teal-700 px-3 py-2 font-semibold text-white disabled:opacity-50"
      :disabled="busy || !patientId"
    >
      {{ busy ? 'Generating…' : 'Generate demo draft' }}
    </button>
  </form>
</template>
