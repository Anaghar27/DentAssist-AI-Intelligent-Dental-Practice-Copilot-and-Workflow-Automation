<script setup lang="ts">
import type { InsuranceRecord } from '#shared/types/insurance'

const { profile } = useStaffProfile()

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'insurance'] })
useHead({ title: 'New insurance draft | DentAssist AI' })

const patientId = ref('')
const file = shallowRef<File>()
const busy = ref(false)
const status = ref('')
const error = ref('')
const done = ref(0)
let action: { patientId: string, file: File, key: string, documentId?: string } | undefined

function select(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
}

async function submit() {
  if (busy.value || !patientId.value || !file.value) return
  busy.value = true
  error.value = ''
  done.value = 0
  if (!action || action.patientId !== patientId.value || action.file !== file.value) {
    action = { patientId: patientId.value, file: file.value, key: crypto.randomUUID() }
  }
  try {
    if (!action.documentId) {
      status.value = 'Uploading PDF…'
      action.documentId = await uploadInsurancePdf(action.patientId, action.file, (percent) => {
        done.value = percent
        if (percent === 100) status.value = 'Verifying uploaded PDF…'
      })
    }
    status.value = 'Extracting insurance draft…'
    const record = await clinicalRequest<InsuranceRecord>('/api/insurance/extract', {
      patientId: action.patientId, documentId: action.documentId, idempotencyKey: action.key,
    })
    await navigateTo(`/insurance/${record.id}`)
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The extraction failed.'
    if (error.value.includes('Submit a new extraction key')) action.key = crypto.randomUUID()
  }
  finally {
    busy.value = false
    status.value = ''
  }
}
</script>

<template>
  <section class="max-w-2xl space-y-5">
    <NuxtLink
      to="/insurance"
      class="text-sm text-teal-800 underline"
    >Insurance processing</NuxtLink>
    <h1 class="text-2xl font-bold">
      New insurance draft
    </h1>
    <p v-if="profile?.demo">
      Use the supplied fictional benefit summary. Drafts require human review.
    </p>
    <p v-else>
      Upload a searchable synthetic PDF, up to 5 MiB and 15 pages. Drafts require human review.
    </p>
    <DemoFixtureForm
      v-if="profile?.demo"
      category="insurance"
    />
    <form
      v-else
      class="space-y-5 rounded-md border bg-white p-5"
      @submit.prevent="submit"
    >
      <fieldset
        :disabled="busy"
        class="space-y-4"
      >
        <ClinicalPatientSelect
          v-model="patientId"
          label="Synthetic patient"
        />
        <label class="block text-sm font-semibold">
          Insurance PDF
          <input
            type="file"
            accept=".pdf,application/pdf"
            class="mt-2 block w-full"
            @change="select"
          >
        </label>
      </fieldset>
      <p
        v-if="status"
        role="status"
      >
        {{ status }}
      </p>
      <progress
        v-if="busy && status.startsWith('Uploading')"
        :value="done"
        max="100"
        aria-label="PDF upload progress"
        class="w-full"
      />
      <p
        v-if="error"
        role="alert"
        class="text-sm text-red-800"
      >
        {{ error }}
      </p>
      <button
        type="submit"
        :disabled="busy || !patientId || !file"
        class="rounded-md bg-teal-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
      >
        Extract insurance draft
      </button>
    </form>
  </section>
</template>
